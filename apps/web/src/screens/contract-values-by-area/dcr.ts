import type { DcrProjectReason } from '@shakti/contracts';

// DCR certificates: the contract values browser code reads (see `contract-values.ts`).

// J8 DCR/ALMM and loan gates on dispatch: the certificate number's shape and length, how many
// serials one change takes, and why a panel is not DCR-valid.
export const DCR_CERTIFICATE_PATTERN = '[A-Za-z0-9][A-Za-z0-9/_.-]*';

export const DCR_CERTIFICATE_NO_MAX = 80;

export const DCR_SERIALS_MAX = 200;

export const DCR_PROJECT_REASONS = [
  'dcr_module_not_dcr',
  'dcr_almm_missing',
  'dcr_module_untracked',
  'dcr_certificate_missing',
  'dcr_serials_none',
] as const satisfies readonly DcrProjectReason[];
