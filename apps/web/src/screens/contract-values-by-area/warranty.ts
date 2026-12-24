import type { WarrantyClaimState, WarrantySettlement } from '@shakti/contracts';

// Warranty claims: the contract values browser code reads (see `contract-values.ts`).

// R3 warranty claims
/** The states of a warranty claim, in the order its steps run. */
export const WARRANTY_CLAIM_STATES = [
  'raised',
  'serial_identified',
  'replacement_issued',
  'rma_raised',
  'closed',
  'rejected',
] as const satisfies readonly WarrantyClaimState[];

/** How a supplier settles a claim. */
export const WARRANTY_SETTLEMENTS = [
  'credit',
  'replacement',
] as const satisfies readonly WarrantySettlement[];
