import { DomainError, newId, SentWithSchema, type Principal } from '@shakti/contracts';
import {
  assertDrawnFor,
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
import { answeredFor } from './result';

/** The caller of an action; `unauthorized` when nobody is signed in. */
export async function signedIn(): Promise<Principal> {
  const principal = await currentPrincipal();
  if (!principal) throw new DomainError('unauthorized');
  answeredFor(principal.id);
  return principal;
}

/**
 * The caller of an action that counts, pays, asks another service or stores something before its
 * command runs, or without one: refused at once when the page is not theirs (`assertDrawnFor()`), so
 * that nothing is spent, tried or counted in their name.
 */
export async function signedInOnOwnPage(sentWith: unknown): Promise<Principal> {
  const principal = await signedIn();
  const said = typeof sentWith === 'object' && sentWith !== null && 'person' in sentWith;
  assertDrawnFor(principal, said && typeof sentWith.person === 'string' ? sentWith.person : null);
  return principal;
}

/**
 * The caller of a background read the person did not ask for (the bell's poll, a progress check):
 * `unauthorized` when nobody is signed in, and the session is never extended by it (WEB-8).
 */
export async function signedInQuietly(): Promise<Principal> {
  const principal = await currentPrincipalQuietly();
  if (!principal) throw new DomainError('unauthorized');
  answeredFor(principal.id);
  return principal;
}

/** The caller as they act in one company they hold a role in (their grants and team there). */
export async function signedInIn(entityId: number): Promise<Principal> {
  // Nobody signed in is `unauthorized`, as `signedIn()` says; only a company not held is `forbidden`.
  await signedIn();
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
 * The options of a command that no page of the BOS sends: the field app, the voice worker, the
 * connector. The caller's address and browser for the audit row, the nudge that has the outbox
 * publisher deliver the command's events at once, and the call's key when it sent one, so a repeat
 * acts once (docs/06-api.md §1).
 */
export function callerOptions(
  meta: { client: ClientMeta },
  idempotencyKey?: string,
): ExecuteOptions {
  return {
    client: meta.client,
    onCommitted: nudgeOutbox,
    drawnFor: undefined,
    ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
  };
}

/**
 * The options every action passes to `executeCommand`: `callerOptions()`, and what the page sent
 * beside its input (`SentWith`, from `useCommand()` or `useSentWith()`). Its companies are compared
 * with those in view (`companyChanged()`), and its person with the one signed in
 * (`assertDrawnFor()`): a page that does not say whose it is, one of an earlier release among them,
 * is refused.
 */
export function commandOptions(meta: { client: ClientMeta }, sentWith: unknown): ExecuteOptions {
  if (typeof sentWith !== 'object' || sentWith === null) {
    return { ...callerOptions(meta), drawnFor: null };
  }
  const { key, openedFor, person } = parseInput(SentWithSchema, sentWith);
  return { ...callerOptions(meta, key), openedFor, drawnFor: person ?? null };
}

/**
 * `commandOptions()` for a write whose answer is never given again (a download, the opening of a
 * paper, a dial): whose page it was, and for which companies, count, and the key is left out.
 */
export function unkeyedOptions(meta: { client: ClientMeta }, sentWith: unknown): ExecuteOptions {
  const options = commandOptions(meta, sentWith);
  delete options.idempotencyKey;
  return options;
}

/**
 * Runs a write that reads or does something before its command: where another tab's change of
 * company is why that finds nothing, or is refused, it is said as the command itself says it, and
 * for a page of somebody else none of it is done (`assertDrawnFor()`).
 */
export async function asItsCommandSays<T>(
  principal: Principal,
  { openedFor, drawnFor }: ExecuteOptions,
  write: () => Promise<T>,
): Promise<T> {
  assertDrawnFor(principal, drawnFor);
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
