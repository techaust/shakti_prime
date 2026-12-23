import type { AnyMachine } from './define-machine';
import { agentActionMachine } from './machines/agent-action';
import { customerLoanMachine } from './machines/customer-loan';
import { dispatchMachine } from './machines/dispatch';
import { duplicateCandidateMachine } from './machines/duplicate-candidate';
import { documentFilingMachine } from './machines/document-filing';
import { expenseClaimMachine } from './machines/expense-claim';
import { fileUploadMachine } from './machines/file-upload';
import { inboxItemMachine } from './machines/inbox-item';
import { knowledgeFileMachine } from './machines/knowledge-file';
import { leaveRequestMachine } from './machines/leave-request';
import { opportunityMachine } from './machines/opportunity';
import { playbookDirectiveMachine } from './machines/playbook-directive';
import { projectStandardMachine } from './machines/project-standard';
import { projectSuryaGharMachine } from './machines/project-surya-ghar';
import { purchaseOrderMachine } from './machines/purchase-order';
// HR2 attendance review and regularisation
import { regularisationMachine } from './machines/regularisation';
import { qcInspectionMachine } from './machines/qc-inspection';
import { quoteMachine } from './machines/quote';
import { reservationMachine } from './machines/reservation';
import { salesOrderMachine } from './machines/sales-order';
import { scheduleSlotMachine } from './machines/schedule-slot';
import { serialMachine } from './machines/serial';
// H3 stock counts
import { stockCountMachine } from './machines/stock-count';
// R2 returns and the surplus pool
import { stockReturnMachine } from './machines/stock-return';
import { subsidyGateMachine } from './machines/subsidy-gate';
// F3 field jobs in the app
import { surveyMachine } from './machines/survey';
import { tallyVoucherMachine } from './machines/tally-voucher';
import { taskMachine } from './machines/task';
// FN1 proformas and payment milestones
import { paymentMilestoneMachine } from './machines/payment-milestone';
import { proformaMachine } from './machines/proforma';
import { warrantyClaimMachine } from './machines/warranty-claim';
// DP1 privacy rights
import { privacyRequestMachine } from './machines/privacy-request';
// HR3 incentives
import { incentiveAccrualMachine } from './machines/incentive-accrual';
// VC1 Voice Command mode
import { voiceCommandMachine } from './machines/voice-command';
// J11 handover, warranty and the CMC register
import { cmcMachine } from './machines/cmc';
// vs-buying: throwing an import away
import { importJobMachine } from './machines/import-job';

/**
 * Every state machine of BLUEPRINT §19 item 2, and the upload's checks, in the order the
 * specification index lists them.
 */
export const MACHINES: readonly AnyMachine[] = [
  opportunityMachine,
  taskMachine,
  duplicateCandidateMachine,
  quoteMachine,
  salesOrderMachine,
  dispatchMachine,
  projectStandardMachine,
  projectSuryaGharMachine,
  subsidyGateMachine,
  customerLoanMachine,
  warrantyClaimMachine,
  documentFilingMachine,
  fileUploadMachine,
  expenseClaimMachine,
  playbookDirectiveMachine,
  tallyVoucherMachine,
  agentActionMachine,
  inboxItemMachine,
  knowledgeFileMachine,
  // H1 stock ledger
  serialMachine,
  // J6 QC inspections
  qcInspectionMachine,
  // H3 stock counts
  stockCountMachine,
  // J5 scheduling board
  scheduleSlotMachine,
  // U2 purchase orders
  purchaseOrderMachine,
  // HR1 people and leave
  leaveRequestMachine,
  // FN1 proformas and payment milestones
  proformaMachine,
  paymentMilestoneMachine,
  // H2 reservations
  reservationMachine,
  // DP1 privacy rights
  privacyRequestMachine,
  // F3 field jobs in the app
  surveyMachine,
  // HR3 incentives
  incentiveAccrualMachine,
  // VC1 Voice Command mode
  voiceCommandMachine,
  // HR2 attendance review and regularisation
  regularisationMachine,
  // R2 returns and the surplus pool
  stockReturnMachine,
  // J11 handover, warranty and the CMC register
  cmcMachine,
  // vs-buying: throwing an import away
  importJobMachine,
];

/**
 * The machines a command drives: some command in `packages/domain/src/commands` calls
 * `transition()` with each (checked by `registry.test.ts`). The others are specifications that the
 * commands of their phase follow when they are built.
 */
export const MACHINES_IN_USE: ReadonlySet<string> = new Set([
  'opportunity',
  'task',
  'file_upload',
  'duplicate_candidate',
  'quote',
  'sales_order',
  'agent_action',
  'inbox_item',
  'knowledge_file',
  'playbook_directive',
  // H1 stock ledger
  'serial',
  // H3 stock counts
  'stock_count',
  // R3 warranty claims
  'warranty_claim',
  // TC2 Tally ingest
  'tally_voucher',
  // U2 purchase orders
  'purchase_order',
  // HR1 people and leave
  'leave_request',
  // FN1 proformas and payment milestones
  'proforma',
  'payment_milestone',
  // H2 reservations
  'reservation',
  // J1 projects
  'project_standard',
  // J2 customer loans
  'customer_loan',
  // J6 QC inspections
  'qc_inspection',
  // F4 attendance and expense capture
  'expense_claim',
  // D2 dispatch
  'dispatch',
  // J5 scheduling board
  'schedule_slot',
  // DP1 privacy rights
  'privacy_request',
  // HR3 incentives
  'incentive_accrual',
  // VC1 Voice Command mode
  'voice_command',
  // HR2 attendance review and regularisation
  'regularisation',
  // J7 document collection on WhatsApp
  'document_filing',
  // J4 PM Surya Ghar and subsidy gates
  'project_surya_ghar',
  'subsidy_gate',
  // R2 returns and the surplus pool
  'stock_return',
  // J11 handover, warranty and the CMC register
  'cmc',
  // F3 field jobs in the app
  'survey',
  // vs-buying: throwing an import away
  'import_job',
]);

/** The `<machine>_transition_not_allowed` reasons; each has a sentence in the message catalogue. */
export const MACHINE_REASONS: readonly string[] = MACHINES.map((m) => m.illegalReason);
