'use server';

import {
  DialNumberInput,
  DialPlanInput,
  type DialPlanDto,
  ListCallQueueInput,
  ListTeamQueuesInput,
  LogCallInput,
  SearchCallLeadsInput,
  type CallingTeamDto,
  type CallQueuePageDto,
  type DialNumberDto,
  type LeadSearchHitDto,
  type LogCallResultDto,
  type Principal,
  type TeamQueueDto,
} from '@shakti/contracts';
import {
  dialFacts,
  dialNumber as dialNumberQuery,
  dndRecordInput,
  prepareDial,
  recordPhoneDnd,
  toDialPlanDto,
  executeCommand,
  executeQuery,
  listCallQueue as listCallQueueQuery,
  listTeamQueuesAcross,
  loadCallingTeamAcross,
  logCall as logCallCommand,
  searchLeadsAcross,
} from '@shakti/domain';
import { dndRegistry } from '../integrations/dnd/registry';
import { systemWorkersPrincipal } from '../workers/events/system-principal';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  companyRead,
  parseInput,
  requestMeta,
  signedIn,
  signedInIn,
  signedInQuietly,
  testNow,
} from './support';

/** The leads the workspace's search shows: a short list the eye takes in. */
const SEARCH_HITS = 8;

/**
 * The Cold Caller workspace (`/calling`, docs/03-roadmap-appendix/phase1.md §7.2): thin wrappers (docs/06-api.md
 * §4) over the calling queries and `calls.log`. A call of one lead is narrowed to the
 * lead's company, so the caller acts with their team there (AUDIT M24).
 */

/** A caller's queue, or a team member's for a team lead, a page at a time. */
export async function listCallQueue(rawInput: unknown): Promise<ActionResult<CallQueuePageDto>> {
  return toResult('listCallQueue', async () => queuePage(await signedIn(), rawInput));
}

/** The same queue read again while the page is in sight, which never extends the session (WEB-8). */
export async function recheckCallQueue(rawInput: unknown): Promise<ActionResult<CallQueuePageDto>> {
  return toResult('recheckCallQueue', async () => queuePage(await signedInQuietly(), rawInput));
}

async function queuePage(principal: Principal, rawInput: unknown): Promise<CallQueuePageDto> {
  const input = parseInput(ListCallQueueInput, rawInput);
  const { requestId } = await requestMeta();
  return executeQuery(
    principal,
    input.entityId === undefined ? { requestId } : { entityIds: [input.entityId], requestId },
    (context) => listCallQueueQuery(context, input),
    { name: 'listCallQueue' },
  );
}

/** The number to dial (`D`), only inside calling hours. */
export async function dialNumber(rawInput: unknown): Promise<ActionResult<DialNumberDto>> {
  return toResult('dialNumber', async () => {
    const principal = await signedIn();
    const input = parseInput(DialNumberInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => dialNumberQuery(context, input, now),
      { name: 'dialNumber' },
    );
  });
}

/**
 * How a call to the lead's main number would go out (docs/03-roadmap-appendix/phase2.md §5.2): its
 * purpose, the company's number for it and every rule it would break, for the Cold Caller and
 * Converting workspaces before the Dial key exists. The facts are read as the caller; a DND check
 * gone stale is looked up again and recorded by the platform (`crm.phone.dnd_record` as
 * `system:workers`, in a request of its own for the lead's company), as the dial will do.
 */
export async function planCall(rawInput: unknown): Promise<ActionResult<DialPlanDto>> {
  return toResult('planCall', async () => {
    const principal = await signedIn();
    const input = parseInput(DialPlanInput, rawInput);
    const { requestId } = await requestMeta();
    const now = (await testNow()) ?? new Date();
    const facts = await executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => dialFacts(context, input),
      { name: 'planCall' },
    );
    const plan = await prepareDial(facts, now, {
      registry: dndRegistry(),
      record: async (answer) => {
        await executeCommand(
          systemWorkersPrincipal(facts.entityId),
          { entityIds: [facts.entityId], requestId },
          recordPhoneDnd,
          dndRecordInput(facts, facts.contactPhoneId, answer),
        );
      },
    });
    return toDialPlanDto(facts.contactPhoneId, plan, now);
  });
}

/** The workspace's search (`/`): the caller's leads by name, village or phone. */
export async function searchCallLeads(
  rawInput: unknown,
): Promise<ActionResult<LeadSearchHitDto[]>> {
  return toResult('searchCallLeads', async () => {
    const principal = await signedIn();
    const { q } = parseInput(SearchCallLeadsInput, rawInput);
    const { requestId } = await requestMeta();
    return searchLeadsAcross(principal, companyRead(principal, requestId, 'searchCallLeads'), {
      q,
      limit: SEARCH_HITS,
    });
  });
}

/** The team lead's view: each caller of the team and their queue. */
export async function listTeamQueues(rawInput: unknown): Promise<ActionResult<TeamQueueDto[]>> {
  return toResult('listTeamQueues', async () => {
    const input = parseInput(ListTeamQueuesInput, rawInput);
    const principal =
      input.entityId === undefined ? await signedIn() : await signedInIn(input.entityId);
    const { requestId } = await requestMeta();
    return listTeamQueuesAcross(
      principal,
      companyRead(principal, requestId, 'listTeamQueues'),
      input,
    );
  });
}

/**
 * Calling's team as its lead opens it: each caller with what they are behind on, and the leads
 * nobody has. Read once for each company the person leads a team in, as their leads list is.
 */
export async function loadCallingTeam(rawInput: unknown): Promise<ActionResult<CallingTeamDto>> {
  return toResult('loadCallingTeam', async () => {
    const principal = await signedIn();
    const input = parseInput(ListTeamQueuesInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return loadCallingTeamAcross(
      principal,
      companyRead(principal, requestId, 'loadCallingTeam'),
      input,
      now,
    );
  });
}

/** `calls.log`: the call the caller just made, with its outcome. */
export async function logCall(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LogCallResultDto>> {
  return toResult('logCall', async () => {
    const principal = await signedIn();
    const input = parseInput(LogCallInput, rawInput);
    const meta = await requestMeta();
    const now = await testNow();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      logCallCommand,
      input,
      { ...commandOptions(meta, idempotencyKey), ...(now === undefined ? {} : { now }) },
    );
  });
}
