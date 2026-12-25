import {
  CONCIERGE_ACTION_TYPES,
  CONCIERGE_PROPOSAL_KINDS,
  ConciergeReplyBodySchema,
  DomainError,
  type VisitOfferDto,
  type AgentRunDto,
  type ConciergeProposalKind,
  type WhatsAppHandoffReason,
} from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { executeCommand, executeQuery } from '../../command/execute';
import { bindVisitOffer } from '../../commands/projects/visit-bind';
import { offerVisit } from '../../commands/projects/visit-offer';
import { proposeVisit } from '../../commands/projects/visit-propose';
import { istCalendarDate } from '../../numbering/financial-year';
import type { KeyValue } from '../../ports/key-value';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { loadAgentConfig, type ResolvedAgentConfig } from '../config';
import { maxCostInPaise } from '../models';
import type { SpendCap } from '../provider';
import {
  agentPrincipal,
  agentStepKey,
  runAgentStep,
  type AgentStepDeps,
  type RunModel,
} from '../runtime';
import { conciergeFilterFacts } from './facts';
import { filterConciergeAnswer, type ConciergeFilterFacts, type ConciergeVerdicts } from './filter';
import { conciergeMayRun } from './availability';
import { buildConciergePrompt, type ConciergePrompt } from './prompt';
import { readConciergeChat, readConciergeFacts, type ConciergeSkip } from './read-facts';
import { handoffReasonOf, handoffRuleOf, type ConciergeHandoff } from './rules';

// The WhatsApp Concierge's run on one customer message (docs/03-roadmap-appendix/phase2.md §7.2,
// PRD AI-05 and AI-06): bound to the message's chat, the agent reads what the chat holds as itself,
// hands the chat to people at once when a rule says so, else asks the model once, holds the answer
// to the output filter and records each of its three proposals (the reply, the qualification facts,
// a callback) as one step of the agent runtime, keyed by the event and the action type, so a
// redelivered message records nothing twice. Under Shadow, where it starts, a proposal is recorded
// shadowed and nothing is sent; under Needs approval the reply waits for the lead's owner, who sends
// it as written or edited, or discards it. Automatic stays unavailable, so nothing reaches a
// customer without a person. A handoff is not a proposal: the worker hands the chat over through
// the platform's hand-off, since stopping the agent needs no approval.

export const CONCIERGE_PURPOSE = 'whatsapp_reply';

export interface ConciergeDeps extends AgentStepDeps {
  /**
   * The shared store: the model's answer kept for a redelivery (`concierge:answer:{eventId}`), the
   * chat's runs today and its refused answers in a row.
   */
  keyValue: KeyValue;
  /**
   * Hands the chat to people with the reason given (the platform's
   * `messaging.thread.record_hand_off`, which the worker runs as `system:workers`).
   */
  handOff: (reason: WhatsAppHandoffReason) => Promise<void>;
  /**
   * Milliseconds left of the delivery's time (the event route stops at 60 seconds), read before the
   * model is asked; unbounded when left out.
   */
  timeLeft?: () => number;
  /**
   * J9: the reply that sends the customer the times the visit tool offered, in the message
   * catalogue's words (the worker's). Left out, the offer is still kept and the model's own reply
   * stands.
   */
  visitOfferWords?: (offers: readonly VisitOfferDto[]) => string;
}

export interface ConciergeRunInput {
  /** The outbox event that started the run: one run per customer message. */
  eventId: string;
  entityId: number;
  threadId: string;
  /** The customer's message the event names. */
  messageId: string;
}

export type ConciergeRunOutcome =
  /**
   * Switched off, without a spending limit, with too little of the day's spend left, or past the
   * chat's runs for the day: one stopped run is recorded, nothing asked, and the chat goes to
   * people (`no_assistant`).
   */
  | 'stopped'
  /** Nothing to draft on the chat now (`skip` says why): nothing recorded. */
  | 'skipped'
  /** A rule handed the chat to people before the model was asked. */
  | 'handed_off'
  /** The runs were recorded; `handoff` says when the answer handed the chat over too. */
  | 'ran';

export interface ConciergeRunResult {
  outcome: ConciergeRunOutcome;
  runs: Partial<Record<ConciergeProposalKind, AgentRunDto>>;
  skip?: ConciergeSkip;
  /** Why the chat went to people in this run, when it did. */
  handoff?: ConciergeHandoff;
}

/** The Concierge's own cap for a company (`AGENT_DEFAULTS.concierge.companyDailyCapPaise`). */
export function conciergeCeilings(entityId: number): SpendCap[] {
  return [{ paise: AGENT_DEFAULTS.concierge.companyDailyCapPaise, entityId }];
}

/** The most a run's model call is reckoned to cost before anything is read. */
export function conciergeModelEstimatePaise(): number {
  const d = AGENT_DEFAULTS.concierge;
  return maxCostInPaise(d.model, d.promptBytesEstimate, d.maxTokens);
}

/** A delivery with too little time left to ask the model: delivered again, nothing spent. */
export function conciergeOutOfTime(): DomainError {
  return new DomainError('integration_unavailable', 'too little time is left to ask the model', {
    reason: 'concierge_out_of_time',
  });
}

/** The key of the model's answer for one event. */
export const conciergeAnswerKey = (eventId: string): string => `concierge:answer:${eventId}`;
/** The key of a chat's runs on one day in India. */
export const conciergeRunsKey = (entityId: number, threadId: string, day: string): string =>
  `concierge:runs:${String(entityId)}:${threadId}:${day}`;
/** The key of a chat's answers in a row the filter refused or could not read. */
export const conciergeRefusalsKey = (entityId: number, threadId: string): string =>
  `concierge:refusals:${String(entityId)}:${threadId}`;
const countedKey = (eventId: string): string => `concierge:counted:${eventId}`;

const DAY_SECONDS = 2 * 24 * 60 * 60;

/** The step that records a stop: the reply's, with `capReached` as having reached its cap. */
function recordStop(
  input: ConciergeRunInput,
  deps: AgentStepDeps,
  capReached: boolean,
): Promise<AgentRunDto> {
  return runAgentStep(
    {
      agent: 'agent:concierge',
      entityId: input.entityId,
      eventId: input.eventId,
      purpose: CONCIERGE_PURPOSE,
      actionType: CONCIERGE_ACTION_TYPES.reply,
      threadId: input.threadId,
      decide: capReached
        ? () =>
            Promise.reject(
              new DomainError('rate_limited', 'agent:concierge has no room left in its caps', {
                reason: 'agent_spend_cap_reached',
              }),
            )
        : () => Promise.resolve(null),
      ceilings: conciergeCeilings(input.entityId),
    },
    deps,
  );
}

interface KeptAnswer {
  prompt: string;
  text: string;
}

function hashPrompt(prompt: ConciergePrompt): string {
  return createHash('sha256')
    .update(JSON.stringify([prompt.model, prompt.system, prompt.question, prompt.untrusted]))
    .digest('hex');
}

async function keptAnswer(
  eventId: string,
  promptHash: string,
  deps: ConciergeDeps,
): Promise<string | null> {
  try {
    const raw = await deps.keyValue.get(conciergeAnswerKey(eventId));
    if (raw === null) return null;
    const kept = JSON.parse(raw) as Partial<KeptAnswer> | null;
    return kept?.prompt === promptHash && typeof kept.text === 'string' ? kept.text : null;
  } catch (error) {
    deps.logger?.log('warn', 'agent.concierge_answer_not_read', { eventId, error });
    return null;
  }
}

async function keepAnswer(eventId: string, kept: KeptAnswer, deps: ConciergeDeps): Promise<void> {
  try {
    await deps.keyValue.set(
      conciergeAnswerKey(eventId),
      JSON.stringify(kept),
      AGENT_DEFAULTS.concierge.answerTtlSeconds,
    );
  } catch (error) {
    deps.logger?.log('warn', 'agent.concierge_answer_not_kept', { eventId, error });
  }
}

/**
 * The chat's runs today with this event's, counted once however often the event is delivered:
 * whether the chat is still within `runsPerThreadDay`.
 */
async function withinRuns(input: ConciergeRunInput, now: Date, kv: KeyValue): Promise<boolean> {
  const key = conciergeRunsKey(input.entityId, input.threadId, istCalendarDate(now));
  const first = await kv.setIfAbsent(countedKey(input.eventId), '1', DAY_SECONDS);
  const runs = first ? await kv.incr(key, DAY_SECONDS) : Number((await kv.get(key)) ?? '0');
  return runs <= AGENT_DEFAULTS.concierge.runsPerThreadDay;
}

/** The idempotency key of the visit tool's step for one event: one offer or pick per message. */
export const conciergeVisitKey = (eventId: string): string =>
  agentStepKey(eventId, 'agent:concierge', 'projects.visit');

/** What the visit tool made, for the run's reply to be bound to: its offer, or the visit picked. */
type VisitBinding = { batchId: string } | { slotId: string };

/** The refusals the visit tool can meet: the chat then goes to people, who arrange the visit. */
const VISIT_REFUSALS: ReadonlySet<string> = new Set([
  'validation_failed',
  'forbidden',
  'not_found',
  'conflict',
]);

/**
 * The answer with no reply, and the chat for people: the model wrote its reply before anything was
 * known of the visit, so it may thank the customer for a time nobody keeps, and a draft waiting for
 * approval is soon sent.
 */
const leftToPeople = (verdicts: ConciergeVerdicts): ConciergeVerdicts => ({
  ...verdicts,
  reply: null,
  handoff: verdicts.handoff ?? 'other',
});

/**
 * J9: the visit tool's step of a run (docs/03-roadmap-appendix/phase4.md §8.2), as the Concierge
 * in the run bound to the chat, once per message (`conciergeVisitKey()`): an offer of free times
 * for a project the run listed, whose times then make the reply in the catalogue's words; or the
 * customer's pick of the open offer, recorded as a proposed visit a person confirms. When the
 * finder has no free time, the offer's words do not stand, or the pick is refused (lapsed, taken,
 * not sent, a clash since), the chat goes to people and the run records no reply
 * (`leftToPeople()`). Nothing of the customer's words reaches the tool: only a project the run read
 * and an offer's own id. `made` is told what the tool made, which the reply is then bound to.
 */
async function useVisitTool(
  verdicts: ConciergeVerdicts,
  input: ConciergeRunInput,
  facts: ConciergeFilterFacts,
  deps: ConciergeDeps,
  made: (binding: VisitBinding) => void,
): Promise<ConciergeVerdicts> {
  const ask = verdicts.visit;
  if (ask === null) return verdicts;
  const principal = agentPrincipal('agent:concierge', input.entityId);
  const scope = { entityIds: [input.entityId], agentThreadId: input.threadId };
  const options = { drawnFor: undefined, idempotencyKey: conciergeVisitKey(input.eventId) };
  try {
    if (ask.kind === 'pick') {
      const visit = await executeCommand(
        principal,
        scope,
        proposeVisit,
        { entityId: input.entityId, threadId: input.threadId, offerId: ask.offerId },
        options,
      );
      // The reply is the thanks for this pick, and is not sent once its project has ended.
      made({ slotId: visit.id });
      return verdicts;
    }
    const offer = await executeCommand(
      principal,
      scope,
      offerVisit,
      { entityId: input.entityId, threadId: input.threadId, projectId: ask.projectId },
      options,
    );
    if (offer.offers.length === 0 || offer.batchId === null) return leftToPeople(verdicts);
    const words = deps.visitOfferWords?.(offer.offers);
    if (words === undefined) return verdicts;
    const body = ConciergeReplyBodySchema.safeParse(words);
    if (!body.success) return leftToPeople(verdicts);
    // The offer is bound to this reply once the run records it (`projects.visit.bind`).
    made({ batchId: offer.batchId });
    return {
      ...verdicts,
      reply: {
        input: {
          entityId: facts.entityId,
          threadId: facts.threadId,
          accountId: facts.accountId,
          body: body.data,
        },
        subjectType: 'account',
        subjectId: facts.accountId,
        ...(facts.ownerId === null ? {} : { assigneeId: facts.ownerId }),
      },
    };
  } catch (error) {
    if (!(error instanceof DomainError) || !VISIT_REFUSALS.has(error.code)) throw error;
    deps.logger?.log('warn', 'agent.concierge_visit_refused', {
      eventId: input.eventId,
      ask: ask.kind,
      code: error.code,
      reason: error.details?.reason,
    });
    return leftToPeople(verdicts);
  }
}

/** The Concierge's settings for its reply, read as the agent. */
function conciergeSettings(entityId: number): Promise<ResolvedAgentConfig> {
  return executeQuery(
    agentPrincipal('agent:concierge', entityId),
    { entityIds: [entityId] },
    ({ tx }) => loadAgentConfig(tx, 'agent:concierge', CONCIERGE_ACTION_TYPES.reply, entityId),
    { name: 'agents.concierge.settings' },
  );
}

/**
 * Runs the WhatsApp Concierge once for one customer message. It first reads, bound to the chat,
 * who answers it and the customer's newest words: a chat with nothing to draft (people answer it,
 * a person replied, a newer message came) is left alone and nothing is recorded; a rule (HUMAN, a
 * complaint or legal matter, a price or subsidy question) hands it to people before anything else.
 * Then, before the chat's history, lead or rules are read: switched off, without a spending limit,
 * with too little of the day's spend left, or past the chat's runs for the day, one stopped run is
 * recorded and the chat goes to people. Otherwise the model is asked once, each proposal recorded,
 * and the chat handed to people when the AI service could not answer, or the answer asks to, is
 * unsure, or is the third in a row the filter refused.
 */
export async function runConcierge(
  input: ConciergeRunInput,
  deps: ConciergeDeps,
): Promise<ConciergeRunResult> {
  const now = deps.now ?? (() => new Date());
  const d = AGENT_DEFAULTS.concierge;
  const principal = agentPrincipal('agent:concierge', input.entityId);
  const bound = { entityIds: [input.entityId], agentThreadId: input.threadId };
  const job = {
    entityId: input.entityId,
    threadId: input.threadId,
    messageId: input.messageId,
    now: now(),
  };
  const first = await executeQuery(principal, bound, (ctx) => readConciergeChat(ctx, job), {
    name: 'agents.concierge.chat',
    ...(deps.logger === undefined ? {} : { logger: deps.logger }),
  });
  if (first.kind === 'skip') return { outcome: 'skipped', runs: {}, skip: first.skip };

  const refusals = conciergeRefusalsKey(input.entityId, input.threadId);
  const handOff = async (cause: ConciergeHandoff): Promise<void> => {
    await deps.handOff(handoffReasonOf(cause));
    await deps.keyValue.del(refusals);
  };
  const rule = handoffRuleOf(first.chat.answering);
  if (rule !== null) {
    await handOff(rule);
    return { outcome: 'handed_off', runs: {}, handoff: rule };
  }

  // The assistant cannot answer the chat now: recorded once, and people answer it.
  const stop = async (capReached: boolean): Promise<ConciergeRunResult> => {
    const reply = await recordStop(input, deps, capReached);
    await handOff('unavailable');
    return { outcome: 'stopped', runs: { reply }, handoff: 'unavailable' };
  };
  const config = await conciergeSettings(input.entityId);
  if (!conciergeMayRun(config)) return stop(false);
  // The day's spend must have room for the run.
  const caps = [...config.caps, ...conciergeCeilings(input.entityId)];
  const fits = await deps.provider.fits(
    { agent: 'agent:concierge', entityId: input.entityId, caps },
    conciergeModelEstimatePaise(),
  );
  if (!fits) return stop(true);
  if (!(await withinRuns(input, now(), deps.keyValue))) return stop(true);

  const timeLeft = deps.timeLeft ?? (() => Number.POSITIVE_INFINITY);
  if (timeLeft() < d.minModelMs) throw conciergeOutOfTime();

  const read = await executeQuery(
    principal,
    bound,
    (ctx) => readConciergeFacts(ctx, job, first.chat),
    {
      name: 'agents.concierge.facts',
      ...(deps.logger === undefined ? {} : { logger: deps.logger }),
    },
  );
  if (read.kind === 'skip') return { outcome: 'skipped', runs: {}, skip: read.skip };

  const prompt = buildConciergePrompt(read.facts);
  const promptHash = hashPrompt(prompt);
  const filterFacts = conciergeFilterFacts(read.facts);
  let answer: Promise<string> | undefined;
  let verdicts: ConciergeVerdicts | undefined;
  let visitStep: Promise<ConciergeVerdicts> | undefined;
  // J9: the offer this run made or the visit picked in it, bound to its reply's draft once the
  // reply is recorded.
  let binding: VisitBinding | undefined;
  const runs: ConciergeRunResult['runs'] = {};
  // The steps this delivery decided: a step an earlier delivery recorded is not decided again.
  const decided = new Set<ConciergeProposalKind>();
  /** An earlier delivery recorded that the customer gets no reply, and stopped before its end. */
  const leftUnanswered = (): boolean =>
    !decided.has('reply') && runs.reply?.outcome === 'nothing_to_do';
  const verdictsOf = async (model: RunModel): Promise<ConciergeVerdicts> => {
    answer ??= keptAnswer(input.eventId, promptHash, deps).then(
      (kept) =>
        kept ??
        model
          .complete({
            model: prompt.model,
            effort: prompt.effort,
            system: prompt.system,
            question: prompt.question,
            untrusted: prompt.untrusted,
            maxTokens: prompt.maxTokens,
            totalTimeoutMs: Math.min(d.totalTimeoutMs, timeLeft()),
          })
          .then(async (reply) => {
            await keepAnswer(input.eventId, { prompt: promptHash, text: reply.text }, deps);
            return reply.text;
          }),
    );
    const text = await answer;
    const filtered = verdicts ?? filterConciergeAnswer(text, filterFacts);
    // J9: the visit tool runs once, before any proposal is recorded, since an offer makes the reply;
    // never after an earlier delivery left the customer without one, since nothing would tell them
    // of the pick or the times.
    // An ask the run cannot carry on (a pick of an offer that closed before the message) is a
    // refused pick, unless an earlier delivery recorded the reply: that one's pick may stand.
    visitStep ??=
      leftUnanswered() || (filtered.visitUnkept && !decided.has('reply'))
        ? Promise.resolve(filtered)
        : filtered.visitUnkept
          ? Promise.resolve(leftToPeople(filtered))
          : useVisitTool(filtered, input, filterFacts, deps, (made) => {
              binding = made;
            });
    verdicts = await visitStep;
    return verdicts;
  };

  for (const kind of CONCIERGE_PROPOSAL_KINDS) {
    runs[kind] = await runAgentStep(
      {
        agent: 'agent:concierge',
        entityId: input.entityId,
        eventId: input.eventId,
        purpose: CONCIERGE_PURPOSE,
        actionType: CONCIERGE_ACTION_TYPES[kind],
        threadId: input.threadId,
        decide: async (model) => {
          decided.add(kind);
          const decision = (await verdictsOf(model))[kind];
          // The reply names the last message read before it was written: a customer who writes
          // meanwhile has written again since (`answeredMessagesSql()`).
          return kind === 'reply' && decision !== null && 'input' in decision
            ? { ...decision, input: { ...decision.input, readMessageId: read.readMessageId } }
            : decision;
        },
        ceilings: conciergeCeilings(input.entityId),
      },
      deps,
    );
  }

  // J9: the offer goes with the reply that carries its times, as the reply's autonomy decides: in
  // Shadow it is recorded and never sent, so no time of it can be picked; otherwise a time is
  // picked only once a person sent that very draft (`app.visit_offer_choose()`). The thanks for a
  // pick are bound to its visit, so they are not sent once the project has ended.
  const replyAction = runs.reply?.actionId ?? null;
  if (binding !== undefined && replyAction !== null) {
    await executeCommand(
      agentPrincipal('agent:concierge', input.entityId),
      { entityIds: [input.entityId], agentThreadId: input.threadId },
      bindVisitOffer,
      {
        entityId: input.entityId,
        threadId: input.threadId,
        ...binding,
        actionId: replyAction,
      },
      {
        drawnFor: undefined,
        idempotencyKey: agentStepKey(input.eventId, 'agent:concierge', 'projects.visit.bind'),
      },
    );
  }

  // The answers in a row the filter refused, counted only by the delivery that recorded the reply,
  // so a redelivery that completes a partial run counts it once.
  let refusedInARow = 0;
  if (verdicts !== undefined && decided.has('reply')) {
    if (verdicts.reply !== null && 'filtered' in verdicts.reply) {
      refusedInARow = await deps.keyValue.incr(refusals, DAY_SECONDS);
    } else {
      await deps.keyValue.del(refusals);
    }
  } else if (verdicts === undefined) {
    // Every step already recorded by an earlier delivery: the answer it kept, if any, says
    // whether the chat goes to people.
    const kept = await keptAnswer(input.eventId, promptHash, deps);
    if (kept !== null) verdicts = filterConciergeAnswer(kept, filterFacts);
  }
  // The AI service could not answer (an outage, a vendor paused after repeated failures, the spend
  // reached while asking): nothing was drafted for the customer, so people answer the chat now
  // rather than after more unanswered messages (p2-fixes, the lead's item 9). A redelivery that
  // finds the reply recorded so hands over too, in case the first stopped before it did.
  const replyEnded = runs.reply?.outcome;
  const assistantDown = replyEnded === 'unavailable' || replyEnded === 'cap_reached';
  // A redelivery that finds no reply recorded hands over as well: the first delivery may have
  // stopped between a refused pick and the hand-off, and either way the customer waits for an
  // answer. So does a reply step that failed, the visit tool's fault included.
  const unanswered = leftUnanswered() || replyEnded === 'failed';
  const cause: ConciergeHandoff | null = assistantDown
    ? 'unavailable'
    : (verdicts?.handoff ??
      (refusedInARow >= d.refusalsInARow ? 'refusals' : unanswered ? 'other' : null));
  if (cause === null) return { outcome: 'ran', runs };
  await handOff(cause);
  return { outcome: 'ran', runs, handoff: cause };
}
