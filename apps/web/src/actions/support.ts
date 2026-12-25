import {
  DomainError,
  EntityIdSchema,
  IdempotencyKeySchema,
  newId,
  onlySeenIsOff,
  SentWithSchema,
  type Principal,
} from '@shakti/contracts';
import {
  companyChanged,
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
import { noteInView, noteWrite, toResult, type ActionResult } from './result';

/** The caller of an action; `unauthorized` when nobody is signed in. */
export async function signedIn(): Promise<Principal> {
  const principal = await currentPrincipal();
  if (!principal) throw new DomainError('unauthorized');
  noteInView(principal.entityIds);
  return principal;
}

/**
 * The caller of a background read the person did not ask for (the bell's poll, a progress check):
 * `unauthorized` when nobody is signed in, and the session is never extended by it (WEB-8).
 */
export async function signedInQuietly(): Promise<Principal> {
  const principal = await currentPrincipalQuietly();
  if (!principal) throw new DomainError('unauthorized');
  noteInView(principal.entityIds);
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
 * The companies, among those the caller views, where their role gives them one of the home sections. Worked
 * out from the session alone: a server action is a public endpoint, so it never takes the list
 * from the browser, and a caller cannot make it read more companies than they hold roles in.
 */
export async function sessionSectionEntities(...sections: HomeSection[]): Promise<number[]> {
  const principal = await signedIn();
  const session = await currentSession();
  const viewed = (session?.access.entities ?? []).filter((e) =>
    principal.entityIds.includes(e.entityId),
  );
  return [...new Set(sections.flatMap((section) => sectionEntities(viewed, section)))];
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
 * `useCommand()` sends the key together with the companies its page was drawn for (`SentWith`),
 * which the command compares with those in view (`companyChanged()`).
 */
export function commandOptions(meta: { client: ClientMeta }, sentWith?: unknown): ExecuteOptions {
  noteWrite();
  const options: ExecuteOptions = { client: meta.client, onCommitted: nudgeOutbox };
  if (sentWith === undefined) return options;
  if (typeof sentWith === 'string') {
    return { ...options, idempotencyKey: parseInput(IdempotencyKeySchema, sentWith) };
  }
  const { key, openedFor } = parseInput(SentWithSchema, sentWith);
  return { ...options, idempotencyKey: key, openedFor };
}

/**
 * `commandOptions()` for a write whose answer is never given again (a download, the opening of a
 * paper, a dial): the companies its page was drawn for count, and the key is left out.
 */
export function unkeyedOptions(meta: { client: ClientMeta }, sentWith: unknown): ExecuteOptions {
  const options = commandOptions(meta, sentWith);
  delete options.idempotencyKey;
  return options;
}

/**
 * Runs a write that reads something before its command: where another tab's change of company is why
 * that read finds nothing, or is refused, it is said as the command itself says it.
 */
export async function asItsCommandSays<T>(
  principal: Principal,
  { openedFor }: ExecuteOptions,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (refused) {
    throw companyChanged(principal, openedFor, { refused }) ?? refused;
  }
}

/**
 * The companies a write acts for that takes them from the companies in view and not from its form
 * or its record (feedback, a guide, "mark all read", a person's roles, a question, a talk): those
 * its page was drawn for. It runs in exactly these, so the request context refuses one that is no
 * longer in view, and one the person was never given. A write that does not say them is refused.
 */
export function openedCompanies({ openedFor }: ExecuteOptions): [number, ...number[]] {
  const [first, ...others] = openedFor ?? [];
  if (first === undefined) {
    throw new DomainError('forbidden', 'the write does not say which companies it was opened for', {
      reason: 'company_changed',
    });
  }
  return [first, ...others];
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
 * `ZodError`, which the screens would show as an unexpected failure (AUDIT L13). Where only what the
 * page showed (`seen`) has another form nothing typed is wrong: the page is of an older version of
 * the app, and `conflict` asks to refresh it, as the runner does (`checkedInput()`).
 */
export function parseInput<T>(schema: Schema<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    if (onlySeenIsOff(parsed.error.issues)) {
      throw new DomainError('conflict', 'the page sent facts of another form', {
        reason: 'conflict',
      });
    }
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

/**
 * Runs one read for the signed-in person: in the company its input names, with the rights they hold
 * there, as its page shows them, neither more nor less for the other companies they view beside it;
 * or, when the input names none, over every company of their request, with the rights held in each
 * of them. A company they do not view, or hold no role in, is `forbidden`.
 */
export function readAsHeld<T>(
  name: string,
  rawInput: unknown,
  run: NamedRead<T>,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const entityId = companyOf(rawInput);
    const principal = entityId === undefined ? await signedIn() : await signedInIn(entityId);
    const { requestId } = await requestMeta();
    return run(principal, {
      requestId,
      ...(entityId === undefined ? {} : { entityIds: [entityId] }),
    });
  });
}
