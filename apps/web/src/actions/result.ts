import { AsyncLocalStorage } from 'node:async_hooks';
import {
  AsReadChange,
  ChangedMeanwhile,
  CorrectedDayTimes,
  DomainError,
  MoneyChangeDto,
  ReceiptMovedOnDto,
  ScheduleConflictDto,
} from '@shakti/contracts';
import { toDomainError, errorKey } from '../auth/errors';
import type { ErrorKey } from '../i18n/types';
import { reportUnexpected } from '../log';

/** A field of the input that is wrong, and the sentence for it. */
export interface FieldProblem {
  field: string;
  error: ErrorKey;
}

/**
 * What a command or query action answers (review 3, `docs/14-reviews/2026-09-review3-audit.md`):
 * Next.js masks an error thrown from a server action in production, so an action never throws to
 * a screen. A failure names a sentence under `errors.*`, the field it is about when there is one, the
 * other fields that are wrong too (`others`, which a form marks with `useEveryFieldFailure()`),
 * how many people, leads or tasks stand in the way when the refusal counted them
 * (`details.inTheWay`), the name of who holds what was asked for (`details.heldBy`), the serial number
 * a refusal of one is about, which the person scanned or typed (`details.serialNo`), who changed a
 * setting and what since the form was opened, or what moved in a sum of money since the page was read
 * (both `details.changed`; `assertAsRead()` has its own), and, for an unexpected failure, the
 * reference the person reads to support (docs/08-design-system.md §11). A visit or a crew refused for
 * its clashes names them, as the save found them, a correction refused because the day would end
 * before it starts says its times, and a receipt that cannot be taken back names the movement in its
 * way.
 */
export type ActionResult<T> =
  | {
      ok: true;
      data: T;
      /** The companies in view as it was read, with commas; nothing for a write (`toResult()`). */
      inView?: string;
    }
  | {
      ok: false;
      error: ErrorKey;
      reference?: string;
      field?: string;
      others?: FieldProblem[];
      count?: number;
      name?: string;
      serialNo?: string;
      changed?: ChangedMeanwhile;
      conflicts?: ScheduleConflictDto[];
      dayTimes?: CorrectedDayTimes;
      asRead?: AsReadChange;
      moneyChanged?: MoneyChangeDto;
      movedOn?: ReceiptMovedOnDto;
    };

/**
 * The parts of an input that hold what the page showed. Nobody types them, so one that does not fit
 * was sent by a page opened before the app was updated: it is to be loaded again, not corrected.
 */
const PAGE_FACTS = /^(?:shown|shownValue|seen)(?:\.|$)/;

/** A path into an input as an input problem writes it: names, and positions in a list. */
const INPUT_PATH = /^[a-z][a-z_]{0,40}(?:\.(?:[a-z][a-z_]{0,40}|\d{1,4})){0,8}$/i;

/**
 * The field a domain error names itself (a claim's line whose receipt cannot be used,
 * `lines.2.receiptFileId`), when it is a path into the input; never an id or a text. Every error
 * that names one is listed in `error-fields.test.ts`.
 */
function namedField(details: Readonly<Record<string, unknown>> | undefined): string | undefined {
  const field = details?.field;
  return typeof field === 'string' && INPUT_PATH.test(field) ? field : undefined;
}

/** One thing wrong with an input: the field, and the sentence the schema names for it. */
interface InputProblem {
  field: string | undefined;
  reason: ErrorKey | undefined;
}

/**
 * What an input schema finds wrong, in its order: the dotted path of each field, such as
 * `contact.phone`, and the catalogue reason the schema names for it (a consent text version,
 * `consent_version_invalid`), when it names one; else the plain input sentence is said.
 */
function inputProblems(domain: DomainError): InputProblem[] {
  const issues = domain.details?.issues;
  if (domain.code !== 'validation_failed' || !Array.isArray(issues)) return [];
  return (issues as unknown[]).map((issue) => {
    const { path, message } = (issue ?? {}) as { path?: unknown; message?: unknown };
    const field = typeof path === 'string' && path !== '' ? path : undefined;
    if (typeof message !== 'string' || !/^[a-z][a-z_]*$/.test(message)) {
      return { field, reason: undefined };
    }
    const key = errorKey(new DomainError('validation_failed', 'input', { reason: message }));
    return { field, reason: key === message ? (key as ErrorKey) : undefined };
  });
}

/** Every field after the first problem's, once each, with its own sentence. */
function otherFields([first, ...rest]: readonly InputProblem[]): FieldProblem[] {
  const said = new Set([first?.field]);
  return rest.flatMap(({ field, reason }) => {
    if (field === undefined || said.has(field)) return [];
    said.add(field);
    return [{ field, error: reason ?? 'validation_failed' }];
  });
}

/** The clashes a refused save names, when it is the schedule's (`overrideFor()`). */
function refusedClashes(domain: DomainError): ScheduleConflictDto[] | undefined {
  if (domain.code !== 'conflict') return undefined;
  const clashes = ScheduleConflictDto.array().min(1).safeParse(domain.details?.conflicts);
  return clashes.success ? clashes.data : undefined;
}

/** What changed since the page was read, when that is why the press was refused. */
function refusedAsRead(domain: DomainError): AsReadChange | undefined {
  if (domain.code !== 'conflict') return undefined;
  const change = AsReadChange.safeParse(domain.details?.asRead);
  return change.success ? change.data : undefined;
}

/** Who changed a setting and what, when its save was refused for it (`changedMeanwhile()`). */
function refusedAsChanged(domain: DomainError): ChangedMeanwhile | undefined {
  if (domain.code !== 'conflict') return undefined;
  const changed = ChangedMeanwhile.safeParse(domain.details?.changed);
  return changed.success ? changed.data : undefined;
}

/** The movement that keeps a receipt from being taken back, when that is the refusal. */
function refusedMovedOn(domain: DomainError): ReceiptMovedOnDto | undefined {
  if (domain.details?.reason !== 'goods_receipt_moved_on') return undefined;
  const movement = ReceiptMovedOnDto.safeParse(domain.details.movedOn);
  return movement.success ? movement.data : undefined;
}

/** The failure half of an `ActionResult`; an unexpected failure is logged with a reference. */
export function actionFailure(
  action: string,
  e: unknown,
): Extract<ActionResult<never>, { ok: false }> {
  const domain = toDomainError(e);
  const problems = inputProblems(domain);
  if (PAGE_FACTS.test(problems[0]?.field ?? '')) {
    return { ok: false, error: 'page_opened_before' };
  }
  const error = problems[0]?.reason ?? (errorKey(domain) as ErrorKey);
  if (domain.code === 'internal' || domain.code === 'integration_unavailable') {
    return { ok: false, error, reference: reportUnexpected('action.failed', e, { action }) };
  }
  const conflicts = refusedClashes(domain);
  if (conflicts !== undefined) return { ok: false, error, conflicts };
  const asRead = refusedAsRead(domain);
  if (asRead !== undefined) return { ok: false, error, asRead };
  const changed = refusedAsChanged(domain);
  if (changed !== undefined) return { ok: false, error, changed };
  const movedOn = refusedMovedOn(domain);
  if (movedOn !== undefined) return { ok: false, error, movedOn };
  const field = problems[0]?.field ?? namedField(domain.details);
  const others = otherFields(problems);
  const inTheWay = domain.details?.inTheWay;
  const heldBy = domain.details?.heldBy;
  const serialNo = domain.details?.serialNo;
  const moneyChanged = MoneyChangeDto.safeParse(domain.details?.changed);
  const dayTimes = CorrectedDayTimes.safeParse(domain.details?.dayTimes);
  return {
    ok: false,
    error,
    ...(field === undefined ? {} : { field }),
    ...(others.length === 0 ? {} : { others }),
    ...(typeof inTheWay === 'number' ? { count: inTheWay } : {}),
    ...(typeof heldBy === 'string' ? { name: heldBy } : {}),
    ...(typeof serialNo === 'string' && /(?:^|_)serial_/.test(error) ? { serialNo } : {}),
    ...(dayTimes.success ? { dayTimes: dayTimes.data } : {}),
    ...(moneyChanged.success ? { moneyChanged: moneyChanged.data } : {}),
  };
}

/** What an action's body found out for its answer. */
interface Answering {
  inView?: string;
  writes?: boolean;
}
const answering = new AsyncLocalStorage<Answering>();

/** Notes the companies the caller has in view, as `signedIn()` finds them. */
export function noteInView(companies: readonly number[]): void {
  const now = answering.getStore();
  if (now !== undefined) now.inView = companies.join();
}

/** Notes that the action writes (`commandOptions()`): it says itself whose company it is for. */
export function noteWrite(): void {
  const now = answering.getStore();
  if (now !== undefined) now.writes = true;
}

/**
 * Runs an action's body and answers its result: the data, or the failure as a catalogue key. A read
 * says which companies were in view, since another tab may have changed them: a list then does not
 * go on with another company's rows (`useQuery()`, docs/07-security.md §3.1).
 */
export async function toResult<T>(action: string, run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const now: Answering = {};
    const data = await answering.run(now, run);
    return now.inView === undefined || now.writes === true
      ? { ok: true, data }
      : { ok: true, data, inView: now.inView };
  } catch (e) {
    return actionFailure(action, e);
  }
}
