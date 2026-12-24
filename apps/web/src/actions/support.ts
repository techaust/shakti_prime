import {
  DomainError,
  EntityIdSchema,
  IdempotencyKeySchema,
  newId,
  type Principal,
} from '@shakti/contracts';
import {
  executeQuery,
  type ClientMeta,
  type CompanyRead,
  type ExecuteOptions,
} from '@shakti/domain';
import { cookies, headers } from 'next/headers';
import { clientMeta, platformRequestId } from '../auth/client-address';
import {
  currentPrincipal,
  currentPrincipalIn,
  currentPrincipalQuietly,
  currentSession,
} from '../auth/current-principal';
import { sectionEntities, type HomeSection } from '../screens/home';
import { TEST_CLOCK_COOKIE, testClockFrom } from '../test-clock';
import { nudgeOutbox } from '../workers/outbox';
import { toResult, type ActionResult } from './result';

/** The caller of an action; `unauthorized` when nobody is signed in. */
export async function signedIn(): Promise<Principal> {
  const principal = await currentPrincipal();
  if (!principal) throw new DomainError('unauthorized');
  return principal;
}

/**
 * The caller of a background read the person did not ask for (the bell's poll, a progress check):
 * `unauthorized` when nobody is signed in, and the session is never extended by it (WEB-8).
 */
export async function signedInQuietly(): Promise<Principal> {
  const principal = await currentPrincipalQuietly();
  if (!principal) throw new DomainError('unauthorized');
  return principal;
}

/** The caller as they act in one company they hold a role in (their grants and team there). */
export async function signedInIn(entityId: number): Promise<Principal> {
  // Nobody signed in is `unauthorized`, as `signedIn()` says; only a company not held is `forbidden`.
  if ((await currentPrincipal()) === undefined) throw new DomainError('unauthorized');
  const principal = await currentPrincipalIn(entityId);
  if (!principal) throw new DomainError('forbidden', `no role in company ${entityId}`);
  return principal;
}

/**
 * The companies, among those the caller views, where their role gives them a home section. Worked
 * out from the session alone: a server action is a public endpoint, so it never takes the list
 * from the browser, and a caller cannot make it read more companies than they hold roles in.
 */
export async function sessionSectionEntities(section: HomeSection): Promise<number[]> {
  const principal = await signedIn();
  const session = await currentSession();
  const viewed = (session?.access.entities ?? []).filter((e) =>
    principal.entityIds.includes(e.entityId),
  );
  return [...new Set(sectionEntities(viewed, section))];
}

/**
 * One id per incoming request (AUDIT M35): the platform's own request id (CloudFront's
 * `x-amz-cf-id`) when present, so a log line from the database transaction and the platform's
 * request log share it; otherwise a new one.
 * It is passed to `withRequestContext`, which sets `app.request_id` for the audit trail, with the
 * caller's address and browser, which the audit row records (docs/03-roadmap-appendix/backend-weeks-3-5.md §3).
 */
export async function requestMeta(): Promise<{ requestId: string; client: ClientMeta }> {
  const h = await headers();
  return { requestId: platformRequestId(h) ?? newId(), client: clientMeta(h) };
}

/**
 * How a list of several companies is read (`readAcrossCompanies()`): each read as the caller, in the
 * companies they view or narrowed to the one the list names, under the action's own name.
 */
export function companyRead(principal: Principal, requestId: string, name: string): CompanyRead {
  return (scope, read) => executeQuery(principal, { ...scope, requestId }, read, { name });
}

/**
 * The time the journeys set as now for the calling-hours rule, or `undefined` for the server's own
 * clock (always, except on a local runtime; `src/test-clock.ts`).
 */
export async function testNow(): Promise<Date | undefined> {
  return testClockFrom((await cookies()).get(TEST_CLOCK_COOKIE)?.value);
}

/**
 * The options every action passes to `executeCommand`: the caller's address and browser for the
 * audit row, the nudge that has the outbox publisher deliver the command's events at once, and
 * the form's idempotency key when it sent one, so a double submit acts once (docs/06-api.md §1).
 */
export function commandOptions(
  meta: { client: ClientMeta },
  idempotencyKey?: unknown,
): ExecuteOptions {
  return {
    client: meta.client,
    onCommitted: nudgeOutbox,
    ...(idempotencyKey === undefined
      ? {}
      : { idempotencyKey: parseInput(IdempotencyKeySchema, idempotencyKey) }),
  };
}

/** The part of a Zod schema the parser needs; the contracts package owns Zod itself. */
export interface Schema<T> {
  safeParse(
    raw: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

/**
 * Parses an action's input once, answering `validation_failed` with the issues instead of a raw
 * `ZodError`, which the screens would show as an unexpected failure (AUDIT L13).
 */
export function parseInput<T>(schema: Schema<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError('validation_failed', 'invalid input', {
      issues: parsed.error.issues.map((i) => ({
        path: i.path.map(String).join('.'),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}

/** The company an input names, which narrows the request; a list may leave it out. */
function companyOf(rawInput: unknown): number | undefined {
  if (typeof rawInput !== 'object' || rawInput === null || !('entityId' in rawInput)) {
    return undefined;
  }
  return parseInput(EntityIdSchema.optional(), rawInput.entityId);
}

type QueryCall = Parameters<typeof executeQuery>;

type NamedRead<T> = (who: QueryCall[0], within: QueryCall[1]) => Promise<T>;

function readWithin<T>(
  name: string,
  rawInput: unknown,
  run: NamedRead<T>,
  caller: (entityId: number | undefined) => Promise<Principal>,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const entityId = companyOf(rawInput);
    const principal = await caller(entityId);
    const { requestId } = await requestMeta();
    return run(principal, {
      requestId,
      ...(entityId === undefined ? {} : { entityIds: [entityId] }),
    });
  });
}

/**
 * Runs one read for the signed-in person, in a request narrowed to the company its input names,
 * for the lists that read one company or every company of the caller's request. The rights are
 * those of the whole request: over several companies, the ones held in each of them.
 */
export function narrowedRead<T>(
  name: string,
  rawInput: unknown,
  run: NamedRead<T>,
): Promise<ActionResult<T>> {
  return readWithin(name, rawInput, run, () => signedIn());
}

/**
 * `narrowedRead()` with the rights the person holds in the company the input names, as its page
 * shows them there: neither more nor less for the other companies they view beside it. One they do
 * not view, or hold no role in, is `forbidden`; an input that names none reads as `narrowedRead()`.
 */
export function readAsHeld<T>(
  name: string,
  rawInput: unknown,
  run: NamedRead<T>,
): Promise<ActionResult<T>> {
  return readWithin(name, rawInput, run, (entityId) =>
    entityId === undefined ? signedIn() : signedInIn(entityId),
  );
}
