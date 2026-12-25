import type {
  MilestoneState,
  PROJECT_ORDER_CANCELLED_REASON as ContractOrderCancelled,
  ProjectFlow,
  ProjectSegment,
  ProjectState,
} from '@shakti/contracts';

// Projects and their steps: the contract values browser code reads (see `contract-values.ts`).

// J1 projects
/** A project's states, in the order the list's filter offers them. */
export const PROJECT_STATES = [
  'active',
  'on_hold',
  'completed',
  'cancelled',
] as const satisfies readonly ProjectState[];

/** The flows a project follows. */
export const PROJECT_FLOWS = ['standard', 'surya_ghar'] as const satisfies readonly ProjectFlow[];

/** The segments a project is made for. */
export const PROJECT_SEGMENTS = [
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
] as const satisfies readonly ProjectSegment[];

/** A step's states. */
export const MILESTONE_STATES = [
  'open',
  'done',
  'skipped',
] as const satisfies readonly MilestoneState[];

/** The standard steps a project copies when its company published none (`WORKSHOP_DEFAULTS`). */
export const DEFAULT_PROJECT_STEPS = [
  'survey',
  'dispatch',
  'install',
  'commission',
  'handover',
] as const;

/** What stands for a person's reason on a project cancelled with its order. */
export const PROJECT_ORDER_CANCELLED_REASON =
  'order_cancelled' as const satisfies typeof ContractOrderCancelled;
