import type { CalendarDate } from '@shakti/contracts';
import { effectiveOn } from './resolve-rate';

/**
 * One rate of an HSN code or item, or one split of a business line, as the tables keep it. It
 * applies on `[effectiveFrom, effectiveTo)`, and `effectiveTo` is the sooner of the end somebody set
 * (`plannedTo`, null while it applied until changed) and the start of the next one.
 */
export interface TaxPeriod {
  id: string;
  effectiveFrom: CalendarDate;
  effectiveTo: CalendarDate | null;
  plannedTo: CalendarDate | null;
}

type End = CalendarDate | null;

/** The sooner of two ends, where null is no end at all. */
function sooner(a: End, b: End): End {
  if (a === null) return b;
  return b === null || a < b ? a : b;
}

/** The next period to start after `day`. */
function nextAfter<T extends TaxPeriod>(periods: readonly T[], day: CalendarDate): T | undefined {
  return periods
    .filter((p) => p.effectiveFrom > day)
    .reduce<T | undefined>(
      (first, p) => (first === undefined || p.effectiveFrom < first.effectiveFrom ? p : first),
      undefined,
    );
}

export interface PeriodPlan<T extends TaxPeriod> {
  /** The one that applied on the first day: it ends there now. */
  cut: T | null;
  /** Where the new one ends: the end asked for, or the start of one still to come. */
  effectiveTo: End;
  plannedTo: End;
  /** The end of what goes on after the new one's own end at the terms of `cut`; undefined for none. */
  goesOnTo: End | undefined;
}

/**
 * Where a new period from `from` until `to` (the first day without it) fits among the others of its
 * code, item or business line, so that no day is left without one and none has two; null when it
 * does not fit. The one that applies on its first day ends there and goes on after it; one that is
 * still to come follows it. What has already ended or begun is history and is not changed, and a
 * period that would cover the start of a later one is refused.
 */
export function planPeriod<T extends TaxPeriod>(
  periods: readonly T[],
  asked: { from: CalendarDate; to: End },
  today: CalendarDate,
): PeriodPlan<T> | null {
  const { from, to } = asked;
  const current = periods.find((p) => effectiveOn(p, from)) ?? null;
  if (current?.effectiveFrom === from) return null;
  if (current !== null && current.effectiveTo !== null && current.effectiveTo <= today) return null;
  const next = nextAfter(periods, from);
  if (next !== undefined && (to === null ? next.effectiveFrom <= today : to > next.effectiveFrom)) {
    return null;
  }
  const goesOn =
    current !== null &&
    to !== null &&
    (current.effectiveTo === null || current.effectiveTo > to);
  return {
    cut: current,
    effectiveTo: sooner(to, next?.effectiveFrom ?? null),
    plannedTo: to,
    goesOnTo: goesOn ? current.effectiveTo : undefined,
  };
}

export interface TakeBackPlan<T extends TaxPeriod> {
  /** The one before it that goes on in its place, with its new end; null when none adjoins it. */
  goesOn: { period: T; effectiveTo: End } | null;
  /** What the same terms went on as after it: taken away with it, so they are one period again. */
  joined: T | null;
}

/**
 * What taking `taken` back leaves: the period before it gets back the end it had, which is its own
 * planned end or the start of the next one. `sameTerms` says whether two periods tax alike, and
 * `free` whether nobody has used one, so the piece that carried on after `taken` can go too.
 */
export function planTakeBack<T extends TaxPeriod>(
  periods: readonly T[],
  taken: T,
  sameTerms: (a: T, b: T) => boolean,
  free: (period: T) => boolean,
): TakeBackPlan<T> {
  const others = periods.filter((p) => p.id !== taken.id);
  const before = others.find((p) => p.effectiveTo === taken.effectiveFrom);
  if (before === undefined) return { goesOn: null, joined: null };
  const next = nextAfter(others, before.effectiveFrom);
  const joined =
    next !== undefined &&
    next.effectiveFrom === taken.effectiveTo &&
    next.plannedTo === before.plannedTo &&
    sameTerms(before, next) &&
    free(next)
      ? next
      : null;
  const following = joined === null ? next : nextAfter(others, joined.effectiveFrom);
  const effectiveTo = sooner(before.plannedTo, following?.effectiveFrom ?? null);
  // Its own planned end is the very day the taken one began: it ends there still.
  if (effectiveTo === taken.effectiveFrom) return { goesOn: null, joined: null };
  return { goesOn: { period: before, effectiveTo }, joined };
}
