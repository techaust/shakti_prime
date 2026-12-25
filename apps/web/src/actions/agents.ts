'use server';

// The Agent Inbox and Admin › Agents (docs/03-roadmap-appendix/phase1.md §7.1).

import {
  ApproveInboxItemInput,
  EditInboxItemInput,
  InboxItemRefInput,
  ListInboxDecidedInput,
  ListInboxInput,
  AgentWeeksInput,
  SaveAgentSettingsInput,
  SetKillSwitchInput,
  QuoteSuggestionInput,
  ShadowReportInput,
  SignOffPromotionInput,
  AgentSettingsInput,
  type Principal,
  type PromotionSignoffDto,
  type AgentConfigDto,
  type AgentSettingsDto,
  type AgentSpendSummaryDto,
  type AgentWeeksDto,
  type InboxCountDto,
  type InboxDecidedPageDto,
  type InboxDecisionDto,
  type InboxItemDoneDto,
  type InboxItemDto,
  type InboxPageDto,
  type InboxWaitingDto,
  type QuoteSuggestionDto,
  type SavedAgentSettingsDto,
  type ShadowReportDto,
} from '@shakti/contracts';
import {
  approveInboxItem as approveCommand,
  completeInboxItem as completeCommand,
  countInboxAcross,
  countInboxWaitingAcross,
  dismissInboxItem as dismissCommand,
  editInboxItem as editCommand,
  executeCommand,
  executeQuery,
  listInboxAcross,
  listInboxDecidedAcross,
  loadAgentSettings as loadAgentSettingsQuery,
  loadAgentSpendSummary as loadAgentSpendSummaryQuery,
  loadAgentWeeks as loadAgentWeeksQuery,
  loadQuoteSuggestion as loadQuoteSuggestionQuery,
  rejectInboxItem as rejectCommand,
  saveAgentSettings as saveAgentSettingsCommand,
  setKillSwitch as setKillSwitchCommand,
  loadShadowReport as shadowReportQuery,
  signOffPromotion as signOffPromotionCommand,
  type AnyCommand,
} from '@shakti/domain';
import { inboxCountKey, inboxCounts } from './inbox-count-cache';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  companyRead,
  parseInput,
  requestMeta,
  signedIn,
  signedInQuietly,
  type Schema,
} from './support';

/** The caller's open inbox items in the companies being viewed, newest first, a page at a time. */
export async function listInbox(rawInput: unknown): Promise<ActionResult<InboxPageDto>> {
  return toResult('listInbox', async () => inboxPage(await signedIn(), rawInput));
}

/** How many items wait for the caller, by company and kind, for the inbox's own tabs and filters. */
export async function inboxWaiting(): Promise<ActionResult<InboxWaitingDto>> {
  return toResult('inboxWaiting', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return countInboxWaitingAcross(principal, companyRead(principal, requestId, 'inboxWaiting'));
  });
}

/** What was decided in the last 30 days, as far as the caller's rights reach, the latest first. */
export async function listInboxDecided(
  rawInput: unknown,
): Promise<ActionResult<InboxDecidedPageDto>> {
  return toResult('listInboxDecided', async () => {
    const principal = await signedIn();
    const input = parseInput(ListInboxDecidedInput, rawInput);
    const { requestId } = await requestMeta();
    return listInboxDecidedAcross(
      principal,
      companyRead(principal, requestId, 'listInboxDecided'),
      input,
    );
  });
}

/**
 * What each drafted reply of the caller's inbox answers now, and whether the visit it is about has
 * ended, read again while the inbox is in view so its card says when the customer has written
 * since or it cannot be sent. Never extends the session (WEB-8).
 */
export async function recheckAnsweredMessages(): Promise<
  ActionResult<Pick<InboxItemDto, 'id' | 'answers' | 'visitEnded'>[]>
> {
  return toResult('recheckAnsweredMessages', async () => {
    const page = await inboxPage(await signedInQuietly(), {
      agent: 'agent:concierge',
      limit: 100,
    });
    return page.items.map(({ id, answers, visitEnded }) => ({ id, answers, visitEnded }));
  });
}

async function inboxPage(principal: Principal, rawInput: unknown): Promise<InboxPageDto> {
  const input = parseInput(ListInboxInput, rawInput);
  const { requestId } = await requestMeta();
  return listInboxAcross(principal, companyRead(principal, requestId, 'listInbox'), input);
}

/**
 * AG1: a suggested quote of the Sizing & Quote agent, as its Inbox card and the quote builder read
 * it, worked out now under the caller's own permissions, in a request narrowed to its company.
 */
export async function quoteSuggestion(
  rawInput: unknown,
): Promise<ActionResult<QuoteSuggestionDto>> {
  return toResult('quoteSuggestion', async () => {
    const principal = await signedIn();
    const input = parseInput(QuoteSuggestionInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadQuoteSuggestionQuery(context, input),
      { name: 'quoteSuggestion' },
    );
  });
}

/**
 * How many inbox items wait for the caller, for the count in the top bar: reused for a few seconds
 * per person and company scope, since every staff page reads it (`inbox-count-cache.ts`).
 */
export async function inboxCount(): Promise<ActionResult<InboxCountDto>> {
  return toResult('inboxCount', async () => {
    const principal = await signedIn();
    const key = inboxCountKey(principal.id, principal.entityIds);
    const kept = inboxCounts.get(key, Date.now());
    if (kept !== undefined) return { open: kept };
    const { requestId } = await requestMeta();
    const count = await countInboxAcross(
      principal,
      companyRead(principal, requestId, 'inboxCount'),
    );
    inboxCounts.set(key, count.open, Date.now());
    return count;
  });
}

/**
 * A decision on a suggestion, in a request narrowed to its company, so the command it runs acts
 * there as the person who decides.
 */
async function decide(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<InboxDecisionDto>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    const decision = (await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as InboxDecisionDto;
    // The top bar's count is read afresh for the person who decided.
    inboxCounts.forget(principal.id);
    return decision;
  });
}

/** Approve a suggestion that needs approval: it runs as proposed, as the person who approves. */
export async function approveSuggestion(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<InboxDecisionDto>> {
  return decide(
    'approveSuggestion',
    ApproveInboxItemInput,
    approveCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Edit and approve: the suggestion runs with the fields the person changed. */
export async function editSuggestion(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<InboxDecisionDto>> {
  return decide('editSuggestion', EditInboxItemInput, editCommand, rawInput, idempotencyKey);
}

/** Reject: nothing runs. */
export async function rejectSuggestion(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<InboxDecisionDto>> {
  return decide('rejectSuggestion', InboxItemRefInput, rejectCommand, rawInput, idempotencyKey);
}

/** Dismiss a suggestion to act on yourself: nothing runs. */
export async function dismissSuggestion(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<InboxDecisionDto>> {
  return decide('dismissSuggestion', InboxItemRefInput, dismissCommand, rawInput, idempotencyKey);
}

/**
 * The agents at the level being viewed: the company chosen, or the group; or one company the
 * caller works in, named by `entityId` (AU1: a demotion notice opens its company).
 */
export async function agentSettings(rawInput?: unknown): Promise<ActionResult<AgentSettingsDto>> {
  return toResult('agentSettings', async () => {
    const principal = await signedIn();
    const input = parseInput(AgentSettingsInput, rawInput ?? {});
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      input.entityId === undefined ? { requestId } : { entityIds: [input.entityId], requestId },
      (context) => loadAgentSettingsQuery(context),
      { name: 'agentSettings' },
    );
  });
}

/**
 * The shadow report of one company and period (A1): the Triage agent's shadowed proposals beside
 * what people did, in a request for that company.
 */
export async function shadowReport(rawInput: unknown): Promise<ActionResult<ShadowReportDto>> {
  return toResult('shadowReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ShadowReportInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => shadowReportQuery(context, input),
      { name: 'shadowReport' },
    );
  });
}

/**
 * What the assistants spent at the level being viewed, or in the one company named: today beside
 * the daily limit, and this month beside last month to the same day.
 */
export async function agentSpendSummary(
  rawInput?: unknown,
): Promise<ActionResult<AgentSpendSummaryDto>> {
  return toResult('agentSpendSummary', async () => {
    const principal = await signedIn();
    const input = parseInput(AgentSettingsInput, rawInput ?? {});
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      input.entityId === undefined ? { requestId } : { entityIds: [input.entityId], requestId },
      (context) => loadAgentSpendSummaryQuery(context),
      { name: 'agentSpendSummary' },
    );
  });
}

/** One assistant's record in one company week by week, in a request for that company. */
export async function agentWeeks(rawInput: unknown): Promise<ActionResult<AgentWeeksDto>> {
  return toResult('agentWeeks', async () => {
    const principal = await signedIn();
    const input = parseInput(AgentWeeksInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadAgentWeeksQuery(context, input),
      { name: 'agentWeeks' },
    );
  });
}

/** A setting for one company runs in a request for it; one for the group in one for every company. */
async function setting<T = AgentConfigDto>(
  action: string,
  schema: Schema<{ entityId: number | null }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      input.entityId === null
        ? { requestId: meta.requestId }
        : { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as T;
  });
}

/**
 * One assistant's page saved with one press: its daily limit and its kinds of work together, or
 * nothing when a setting is no longer what the person saw.
 */
export async function saveAgentSettings(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SavedAgentSettingsDto>> {
  return setting<SavedAgentSettingsDto>(
    'saveAgentSettings',
    SaveAgentSettingsInput,
    saveAgentSettingsCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Stops every agent or one, or lets it run again. */
export async function setKillSwitch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<AgentConfigDto>> {
  return setting(
    'setKillSwitch',
    SetKillSwitchInput,
    setKillSwitchCommand,
    rawInput,
    idempotencyKey,
  );
}

/**
 * AU1: the Executive's sign-off that one agent's action type runs on its own in one company, in a
 * request for that company; the command counts the figures again and refuses below the rule.
 */
export async function signOffPromotion(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PromotionSignoffDto>> {
  return toResult('signOffPromotion', async () => {
    const principal = await signedIn();
    const input = parseInput(SignOffPromotionInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      signOffPromotionCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Routed work the person has dealt with leaves their inbox. */
export async function completeRoutedWork(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<InboxItemDoneDto>> {
  return toResult('completeRoutedWork', async () => {
    const principal = await signedIn();
    const input = parseInput(InboxItemRefInput, rawInput);
    const meta = await requestMeta();
    const done = await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      completeCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
    inboxCounts.forget(principal.id);
    return done;
  });
}
