import type {
  CommissionBasis,
  DispositionNextAction,
  ScoreFactor,
  StageExitField,
  SystemSizeUnit,
} from '@shakti/contracts';

// Settings for calling, scoring, stages and commission: the contract values browser code reads (see `contract-values.ts`).

/** What the queue does after a call outcome, in the order the settings page offers them. */
export const DISPOSITION_NEXT_ACTIONS = [
  'callback',
  'retry',
  'qualified',
  'not_interested',
  'wrong_number',
  'nurture',
] as const satisfies readonly DispositionNextAction[];

/** What a lead score rule looks at. */
export const SCORE_FACTORS = [
  'source',
  'segment',
  'district',
  'system_size',
  'age_days',
] as const satisfies readonly ScoreFactor[];

/** The units a system-size rule reads a lead's size in. */
export const SYSTEM_SIZE_UNITS = ['kw', 'hp'] as const satisfies readonly SystemSizeUnit[];

/** Every lead detail a stage's exit rules may name, recorded today or by the sizing panel. */
export const STAGE_EXIT_FIELDS = [
  'site',
  'village',
  'pin',
  'stateCode',
  'source',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
] as const satisfies readonly StageExitField[];

/** The lead details a stage may require today (`RECORDED_STAGE_EXIT_FIELDS`). */
export const RECORDED_STAGE_EXIT_FIELDS = [
  'site',
  'village',
  'pin',
  'source',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
] as const satisfies readonly StageExitField[];

/** The stages every pipeline keeps, which cannot be archived (`PROTECTED_STAGE_KEYS`). */
export const PROTECTED_STAGE_KEYS = ['new', 'qualified', 'quoted'] as const;

/** How a referral commission is worked out. */
export const COMMISSION_BASES = [
  'fixed',
  'percent',
  'per_kw',
  'per_hp',
] as const satisfies readonly CommissionBasis[];

/** The limits the settings forms hold to, as the contracts do. */
export const LOCK_HOURS_MAX = 720;

export const FIRST_CONTACT_SLA_MAX = 10_080;

export const SCORE_POINTS_LIMIT = 50;
