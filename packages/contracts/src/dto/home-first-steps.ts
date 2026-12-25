import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { SegmentSchema } from '../crm/enums';
import { COMPANY_PAPER_DETAILS } from '../paper-gaps';

// What a company still lacks before its first quote, its first purchase and its first day at work
// (docs/runs/phase7/fu-first-morning.md). Each step stands only while the command it speaks for
// would refuse, and says how far it is in counts; what is done is not in the answer. Of one
// company, for one person: only what their work waits for or they may do, and never a figure from a
// table they may not read.

const count = z.number().int().min(0);

/** The steps in their order: the first quote, the first purchase, the first day, the first lead. */
export const HOME_FIRST_STEPS = [
  'company_details',
  'gst_rates',
  'people',
  'items',
  'price_list',
  'pump_curve',
  'hub',
  'vendor',
  'staff_list',
  'converter',
  'lead_sources',
] as const;
export type HomeFirstStepKind = (typeof HOME_FIRST_STEPS)[number];

/** What the staff list lacks, in the order HR sets it up. */
export const STAFF_LIST_GAPS = ['shift', 'leave_type', 'person'] as const;
export type StaffListGap = (typeof STAFF_LIST_GAPS)[number];

export const HomeFirstStepDto = z.discriminatedUnion('step', [
  z
    .object({
      step: z.literal('company_details'),
      missing: z.array(z.enum(COMPANY_PAPER_DETAILS)).min(1),
    })
    .strict(),
  z
    .object({
      step: z.literal('gst_rates'),
      /** Items on sale, those of them with no rate today, and whether any rate is in force. */
      items: count,
      withoutRate: count,
      anyRate: z.boolean(),
      /** The business lines whose works contracts are taxed by a split that nobody has set. */
      noSplit: z.array(SegmentSchema),
    })
    .strict(),
  z
    .object({
      step: z.literal('people'),
      /** People with a role here besides the Executives: who can sign in, and who has not yet. */
      active: count,
      invited: count,
      withoutTeam: count,
    })
    .strict(),
  z.object({ step: z.literal('items') }).strict(),
  z
    .object({
      step: z.literal('price_list'),
      /** Whether a list prices something here today. */
      inUse: z.boolean(),
      /** Lists somebody has begun and nobody approved. */
      drafts: count,
      /** Price tiers given to customers here, of which no list is in use. */
      tiersWithout: z.array(z.string()),
    })
    .strict(),
  z
    .object({
      step: z.literal('pump_curve'),
      /** Pumps on sale, none of which has a curve. */
      pumps: count.min(1),
      /** The pump, when there is only one. */
      itemId: IdSchema.nullable(),
    })
    .strict(),
  z.object({ step: z.literal('hub') }).strict(),
  z.object({ step: z.literal('vendor') }).strict(),
  z
    .object({ step: z.literal('staff_list'), missing: z.array(z.enum(STAFF_LIST_GAPS)).min(1) })
    .strict(),
  z
    .object({
      step: z.literal('converter'),
      /** Who is set to take qualified leads and has "Taking new leads" off; empty: nobody is set. */
      off: z.array(z.string()),
    })
    .strict(),
  z.object({ step: z.literal('lead_sources') }).strict(),
]);
export type HomeFirstStepDto = z.infer<typeof HomeFirstStepDto>;

/** Why new leads do not come to somebody whose work they are. */
export const HomeOwnLeadsDto = z
  .object({
    /** Their own switch, "Taking new leads", is off. */
    off: z.boolean(),
    /** They convert leads and nobody has set them to take qualified ones. */
    notSet: z.boolean(),
  })
  .strict();
export type HomeOwnLeadsDto = z.infer<typeof HomeOwnLeadsDto>;

export const HomeFirstStepsDto = z
  .object({
    entityId: EntityIdSchema,
    steps: z.array(HomeFirstStepDto),
    /** Null for a role that is given no leads, and once both switches are on. */
    ownLeads: HomeOwnLeadsDto.nullable(),
    /** Whether they are on the company's staff list; null for an Executive, who need not be. */
    onStaffList: z.boolean().nullable(),
  })
  .strict();
export type HomeFirstStepsDto = z.infer<typeof HomeFirstStepsDto>;
