import type {
  ChecklistItemKind,
  CostLineKind,
  QcInspectionState,
  VendorKind,
} from '@shakti/contracts';

// Checklists, quality checks and cost lines: the contract values browser code reads (see `contract-values.ts`).

// J6 QC checklists, inspections and cost lines
/** What a checklist item asks for, in the order the editor offers them. */
export const CHECKLIST_ITEM_KINDS = [
  'yes_no',
  'number',
  'text',
  'photo_required',
] as const satisfies readonly ChecklistItemKind[];

/** A quality check's states. */
export const QC_INSPECTION_STATES = [
  'submitted',
  'signed_off',
  'rejected',
] as const satisfies readonly QcInspectionState[];

/** The kinds of a project's charge, in the order the form offers them. */
export const COST_LINE_KINDS = [
  'labour',
  'contractor',
  'other_direct',
] as const satisfies readonly CostLineKind[];

/** A vendor's kinds. */
export const VENDOR_KINDS = ['supplier', 'contractor'] as const satisfies readonly VendorKind[];

/** The most items a checklist holds (`CHECKLIST_ITEMS_MAX`). */
export const CHECKLIST_ITEMS_MAX_WEB = 40;
