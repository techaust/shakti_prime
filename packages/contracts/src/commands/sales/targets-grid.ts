import { z } from 'zod';
import { EntityIdSchema } from '../../ids';
import { CalendarDateSchema } from '../../tax/engine';
import { MetricProgressDto, TargetDto, TargetPeriodSchema, TargetSubjectDto } from './targets';

/**
 * The Targets page as one grid (docs/runs/phase7/vs-insight.md point 9): teams and people down,
 * measures across, for one company and one length of period, this one or the next.
 */
export const TargetsGridInput = z
  .object({
    entityId: EntityIdSchema,
    period: TargetPeriodSchema.default('month'),
    which: z.enum(['current', 'next']).default('current'),
    historyLimit: z.number().int().min(1).max(100).default(30),
  })
  .strict();
export type TargetsGridInput = z.input<typeof TargetsGridInput>;

/**
 * How much of the period is gone, as a share from 0 to 1. `working_days` leaves out the company's
 * holidays and the days of the week every shift of the company has off; `calendar_days` counts
 * every day, for a company that has recorded neither. `byToday` counts today, `byYesterday` does
 * not.
 */
export const PeriodGoneDto = z
  .object({
    rule: z.enum(['working_days', 'calendar_days']),
    byToday: z.number().min(0).max(1),
    byYesterday: z.number().min(0).max(1),
  })
  .strict();
export type PeriodGoneDto = z.infer<typeof PeriodGoneDto>;

/**
 * One box of the grid: the target that holds and what was done against it. `actual` is null for a
 * period that has not begun, and for a team with more callers than the grid lists. `behind` is
 * whether less was done than the share of the period gone by yesterday, so nobody is behind by a
 * day that is not over; false without a target and for a period of one day. `lastTarget` is what
 * stood at the start of the period before, null for none.
 */
export const TargetCellDto = MetricProgressDto.extend({
  actual: z.number().nullable(),
  behind: z.boolean(),
  lastTarget: z.number().nullable(),
}).strict();
export type TargetCellDto = z.infer<typeof TargetCellDto>;

export const TargetsGridRowDto = TargetSubjectDto.extend({
  /** One cell for each measure, in the measures' order. */
  cells: z.array(TargetCellDto),
}).strict();
export type TargetsGridRowDto = z.infer<typeof TargetsGridRowDto>;

/**
 * A target as it was set, with the one it replaced for the same subject, measure and length of
 * period: `was` is null when there was none, or it had been taken away.
 */
export const TargetChangeDto = TargetDto.extend({ was: z.number().nullable() }).strict();
export type TargetChangeDto = z.infer<typeof TargetChangeDto>;

export const TargetsGridDto = z
  .object({
    entityId: EntityIdSchema,
    period: TargetPeriodSchema,
    startsOn: CalendarDateSchema,
    endsOn: CalendarDateSchema,
    /** The first day of the period before, whose targets `lastTarget` holds. */
    lastStartsOn: CalendarDateSchema,
    /** Null for a period of one day and for one that has not begun: nobody is behind in either. */
    gone: PeriodGoneDto.nullable(),
    /** The teams first, then the people, each by name. */
    rows: z.array(TargetsGridRowDto),
    /** The company has more callers than the grid lists. */
    truncated: z.boolean(),
    /** The newest targets set, newest first. */
    history: z.array(TargetChangeDto),
  })
  .strict();
export type TargetsGridDto = z.infer<typeof TargetsGridDto>;
