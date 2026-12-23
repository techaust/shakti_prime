import type { LabelKind } from '@shakti/contracts';

// QR labels: the contract values browser code reads (see `contract-values.ts`).

// Q1 labels
/** What a QR label is for. */
export const LABEL_KINDS = ['serial', 'bin', 'package'] as const satisfies readonly LabelKind[];

/** At most this many labels in one sheet, and in one reprint. */
export const LABEL_SHEET_MAX = 500;

export const LABEL_REPRINT_MAX = 100;
