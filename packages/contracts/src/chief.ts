import { z } from 'zod';
import { MoneySchema, SignedMoneySchema } from './catalogue/enums';
import { EntityIdSchema, IdSchema } from './ids';

// The Chief of Staff's morning briefing (AG3, docs/03-roadmap-appendix/phase6.md §2 question 4,
// §5; the run file docs/runs/phase6/ag3-chief-of-staff.md): six deterministic checks run per
// company, and a short narrative the agent writes at 08:00 in India from counts and names only.
// Nothing here carries a cost, a margin or a rate; only the card's cash check, read under a viewer
// who holds `finance.read`, carries money, and it never reaches the agent.

const Count = z.number().int().min(0);

/**
 * The checks, in the card's order (point 2):
 * - `leads_unassigned`: open leads nobody owns, past their pipeline's first-contact limit where
 *   one is set;
 * - `quotes_expiring`: open quotes lapsing within the expiry notice's window (RP1a's figure);
 * - `orders_credit_held`: orders held by the credit check (RP1a's `heldOrdersSql`);
 * - `eway_lapsing`: dispatches on the road whose latest e-way bill lapses within the warning hours,
 *   or has lapsed (D2's lapsing list);
 * - `vouchers_waiting`: Tally entries waiting in the review queue (RP1a's figure, TC3);
 * - `cash_received`: the money received in the last seven days in India against the company's
 *   floor, where one is set (RP1a's received-money figure, TC3).
 */
export const CHIEF_CHECK_KEYS = [
  'leads_unassigned',
  'quotes_expiring',
  'orders_credit_held',
  'eway_lapsing',
  'vouchers_waiting',
  'cash_received',
] as const;
export const ChiefCheckKeySchema = z.enum(CHIEF_CHECK_KEYS);
export type ChiefCheckKey = z.infer<typeof ChiefCheckKeySchema>;

/**
 * The checks the Chief itself may run: those under its own grants. The two of `finance.read` stay
 * on the card, under a viewer who holds it, and never reach the narrative (point 3).
 */
export const CHIEF_NARRATIVE_CHECKS = [
  'leads_unassigned',
  'quotes_expiring',
  'orders_credit_held',
  'eway_lapsing',
] as const satisfies readonly ChiefCheckKey[];
export const ChiefNarrativeCheckSchema = z.enum(CHIEF_NARRATIVE_CHECKS);
export type ChiefNarrativeCheck = z.infer<typeof ChiefNarrativeCheckSchema>;

/**
 * What a check's time is: when the oldest item began to wait (`since`), or when the first item
 * lapses (`until`, a time that may have passed for a lapsed e-way bill).
 */
export const CHIEF_CHECK_TIMES = ['since', 'until'] as const;
export const ChiefCheckTimeSchema = z.enum(CHIEF_CHECK_TIMES);
export type ChiefCheckTime = z.infer<typeof ChiefCheckTimeSchema>;

/**
 * One check of one company, as the card shows it to its viewer. A check the viewer's grants do
 * not cover is absent, never zero. `pastLimit` is null where no limit is set, so a figure without
 * one is a count and an age, never late. The cash check alone carries money: what came in and
 * the floor (null when none is set); it is read only under `finance.read`.
 */
export const ChiefCheckDto = z
  .object({
    check: ChiefCheckKeySchema,
    entityId: EntityIdSchema,
    count: Count,
    /** The oldest item's start, or the first to lapse (`time`); null when nothing was found. */
    at: z.iso.datetime().nullable(),
    time: ChiefCheckTimeSchema,
    limitSet: z.boolean(),
    pastLimit: Count.nullable(),
    /** What came in, less any receipt undone in the days, so it may be below zero. */
    received: SignedMoneySchema.nullable(),
    floor: MoneySchema.nullable(),
  })
  .strict();
export type ChiefCheckDto = z.infer<typeof ChiefCheckDto>;

/** The longest narrative, in characters (point 7). */
export const CHIEF_NARRATIVE_MAX = 600;

/** A narrative as it is kept: the text the output filter passed, masked again. */
export const ChiefNarrativeSchema = z.string().trim().min(1).max(CHIEF_NARRATIVE_MAX);

/** A display name the model may read: Latin letters with spaces, dots, apostrophes and hyphens. */
export const ChiefPersonNameSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[\p{Script=Latin}][\p{Script=Latin} .'-]*$/u);

/** How old a check's oldest item is, or how long until the first lapses, in whole units. */
export const ChiefAgeSchema = z
  .object({ value: z.number().int().min(0).max(9_999), unit: z.enum(['hours', 'days']) })
  .strict();
export type ChiefAge = z.infer<typeof ChiefAgeSchema>;

/**
 * One check as the model reads it (point 4): its key, count, the oldest age (or the time to the
 * first lapse, or since it lapsed), whether a limit is set and how many are past it, and up to
 * `AGENT_DEFAULTS.chief.namesPerCheck` people with the most items. Strict and with no money key:
 * a test scans its keys.
 */
export const ChiefFactDto = z
  .object({
    check: ChiefNarrativeCheckSchema,
    count: Count,
    age: ChiefAgeSchema.nullable(),
    /** `waiting`: the oldest has waited; `lapses_in`: the first lapses in; `lapsed`: it lapsed ago. */
    ageMeans: z.enum(['waiting', 'lapses_in', 'lapsed']),
    limitSet: z.boolean(),
    pastLimit: Count.nullable(),
    people: z.array(z.object({ name: ChiefPersonNameSchema, items: Count }).strict()).max(5),
  })
  .strict();
export type ChiefFactDto = z.infer<typeof ChiefFactDto>;

/** What one company's briefing is made from. */
export const ChiefFactsDto = z
  .object({
    entityId: EntityIdSchema,
    companyName: z.string().min(1).max(120),
    briefingDate: z.iso.date(),
    checks: z.array(ChiefFactDto).max(CHIEF_NARRATIVE_CHECKS.length),
  })
  .strict();
export type ChiefFactsDto = z.infer<typeof ChiefFactsDto>;

/**
 * `chief_briefings.facts_json`: what the narrative was made from, as check keys and whole numbers
 * only (the count, the oldest age in hours, and those past the limit, null with no limit set).
 */
export const ChiefBriefingFactsSchema = z
  .partialRecord(
    ChiefNarrativeCheckSchema,
    z
      .object({
        count: Count,
        ageHours: z.number().int().nullable(),
        pastLimit: Count.nullable(),
      })
      .strict(),
  )
  .refine((v) => Object.keys(v).length <= CHIEF_NARRATIVE_CHECKS.length);
export type ChiefBriefingFacts = z.infer<typeof ChiefBriefingFactsSchema>;

/**
 * `agents.briefing.record`: the Chief's own briefing of one company for one day in India, with the
 * run it was written in.
 */
export const RecordChiefBriefingInput = z
  .object({
    entityId: EntityIdSchema,
    briefingDate: z.iso.date(),
    narrative: ChiefNarrativeSchema,
    facts: ChiefBriefingFactsSchema,
    agentRunId: IdSchema,
  })
  .strict();
export type RecordChiefBriefingInput = z.infer<typeof RecordChiefBriefingInput>;

/** A recorded briefing, as the command answers it: never its words. */
export const ChiefBriefingDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    briefingDate: z.iso.date(),
    checks: Count,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type ChiefBriefingDto = z.infer<typeof ChiefBriefingDto>;

/**
 * One company's card on the home page (point 10): today's narrative with when it was written, if
 * the viewer reads it, and the checks the viewer's own grants run.
 */
export const BriefingCardDto = z
  .object({
    entityId: EntityIdSchema,
    briefingDate: z.iso.date(),
    narrative: z
      .object({ text: ChiefNarrativeSchema, writtenAt: z.iso.datetime() })
      .strict()
      .nullable(),
    checks: z.array(ChiefCheckDto).max(CHIEF_CHECK_KEYS.length),
  })
  .strict();
export type BriefingCardDto = z.infer<typeof BriefingCardDto>;

/** `readBriefingCard`: the card of each company of the request. */
export const ReadBriefingCardInput = z.object({}).strict();
export type ReadBriefingCardInput = z.infer<typeof ReadBriefingCardInput>;

/**
 * The briefing's own kind of run (point 8): shadow-only, under `reports.read` at company scope,
 * with the Chief alone as its agent, so its runs, spend, kill switches, caps and traces go through
 * the agent runtime as every agent's do. It proposes nothing: no input parses
 * (`ChiefComposeProposalInput`), so no action, autonomy or Automatic path ever applies to it.
 */
export const CHIEF_COMPOSE_ACTION_TYPE = 'agents.briefing.compose';
export const ChiefComposeProposalInput = z.never();
