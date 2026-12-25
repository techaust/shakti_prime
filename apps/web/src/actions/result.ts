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

/**
 * What a command or query action answers (review 3, `docs/14-reviews/2026-09-review3-audit.md`):
 * Next.js masks an error thrown from a server action in production, so an action never throws to
 * a screen. A failure names a sentence under `errors.*`, the field it is about when there is one,
 * how many people, leads or tasks stand in the way when the refusal counted them
 * (`details.inTheWay`), who changed a setting and what since the form was opened, or what moved in
 * a sum of money since the page was read (both `details.changed`; `assertAsRead()` has its own),
 * and, for an unexpected failure, the reference the person reads to support
 * (docs/08-design-system.md §11). A visit or a crew refused for its clashes names them, as the save
 * found them, a correction refused because the day would end before it starts says its times, and a
 * receipt that cannot be taken back names the movement in its way.
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: ErrorKey;
      reference?: string;
      field?: string;
      count?: number;
      changed?: ChangedMeanwhile;
      conflicts?: ScheduleConflictDto[];
      dayTimes?: CorrectedDayTimes;
      asRead?: AsReadChange;
      moneyChanged?: MoneyChangeDto;
      movedOn?: ReceiptMovedOnDto;
    };

/** The dotted path of the first input problem, such as `contact.phone`, when the input failed. */
function firstIssuePath(
  details: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  const issues = details?.issues;
  if (!Array.isArray(issues)) return undefined;
  const first: unknown = issues[0];
  if (typeof first !== 'object' || first === null || !('path' in first)) return undefined;
  const path = first.path;
  return typeof path === 'string' && path !== '' ? path : undefined;
}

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

/**
 * The catalogue reason an input schema names for its first problem, when it names one (a consent
 * text version, `consent_version_invalid`); otherwise undefined and the plain input sentence.
 */
function firstIssueReason(
  details: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  const issues = details?.issues;
  if (!Array.isArray(issues)) return undefined;
  const first: unknown = issues[0];
  if (typeof first !== 'object' || first === null || !('message' in first)) return undefined;
  const message = first.message;
  if (typeof message !== 'string' || !/^[a-z][a-z_]*$/.test(message)) return undefined;
  const key = errorKey(new DomainError('validation_failed', 'input', { reason: message }));
  return key === message ? key : undefined;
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
  const reason = domain.code === 'validation_failed' ? firstIssueReason(domain.details) : undefined;
  if (
    domain.code === 'validation_failed' &&
    PAGE_FACTS.test(firstIssuePath(domain.details) ?? '')
  ) {
    return { ok: false, error: 'page_opened_before' };
  }
  const error = (reason ?? errorKey(domain)) as ErrorKey;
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
  const field =
    (domain.code === 'validation_failed' ? firstIssuePath(domain.details) : undefined) ??
    namedField(domain.details);
  const inTheWay = domain.details?.inTheWay;
  const moneyChanged = MoneyChangeDto.safeParse(domain.details?.changed);
  const dayTimes = CorrectedDayTimes.safeParse(domain.details?.dayTimes);
  return {
    ok: false,
    error,
    ...(field === undefined ? {} : { field }),
    ...(typeof inTheWay === 'number' ? { count: inTheWay } : {}),
    ...(dayTimes.success ? { dayTimes: dayTimes.data } : {}),
    ...(moneyChanged.success ? { moneyChanged: moneyChanged.data } : {}),
  };
}

/** Runs an action's body and answers its result: the data, or the failure as a catalogue key. */
export async function toResult<T>(action: string, run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (e) {
    return actionFailure(action, e);
  }
}
