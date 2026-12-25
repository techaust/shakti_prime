import {
  AGENT_FORBIDDEN_PERMISSIONS,
  AGENT_ROLE_KEYS,
  describeEventCatalogue,
  hasGrant,
  NoticePayloadSchema,
  STAFF_ROLE_KEYS,
  SYSTEM_MATRIX,
  type PermissionKey,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import * as contracts from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  asVoiceSession,
  closeDb,
  entityMatrixFixture,
  isPhase5Command,
  isPhase5EventType,
  ownerTeamOf,
  PHASE5_DTOS,
  PHASE5_EVENTS,
  PHASE5_EXPORTS,
  PHASE5_RECORDS,
  PHASE5_SERVICE_COMMANDS,
  principalFor,
  removeEntityMatrixFixture,
  ruleHolds,
  SWEEP_POOLS,
  tallyCompanyOf,
  type Phase5Restricted,
  type SweepPool,
} from '@shakti/db/testing';
import { newId } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import { failureOf, runCommand } from '../../src/command/run-command';
import { FILE_PURPOSE_RULES, UPLOADABLE_PURPOSES } from '../../src/files/purposes';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import * as ageingQ from '../../src/queries/finance/ageing';
import * as expenseApprovalQ from '../../src/queries/finance/expense-approval';
import * as financeDtoQ from '../../src/queries/finance/finance-dto';
import * as giveBackQ from '../../src/queries/finance/give-back';
import * as goodsCreditedQ from '../../src/queries/finance/goods-credited';
import * as jobCostsQ from '../../src/queries/finance/job-costs';
import * as orderPaymentsQ from '../../src/queries/finance/order-payments';
import * as followQ from '../../src/queries/finance/orders-to-follow';
import * as paymentsDueQ from '../../src/queries/finance/payments-due';
import * as proformaPrintQ from '../../src/queries/finance/proforma-print';
import * as reconciliationQ from '../../src/queries/finance/reconciliation';
import * as remindersQ from '../../src/queries/finance/reminders';
import * as stockValuationQ from '../../src/queries/finance/stock-valuation';
import * as tallyWorkQ from '../../src/queries/finance/tally-work';
import * as attendanceQ from '../../src/queries/hr/attendance';
import * as attendanceToDecideQ from '../../src/queries/hr/attendance-to-decide';
import * as hrQ from '../../src/queries/hr/hr';
import * as incentivesQ from '../../src/queries/hr/incentives';
import * as leaveReadsQ from '../../src/queries/hr/leave-reads';
import * as salarySheetsQ from '../../src/queries/hr/salary-sheets';
import * as hrSettingsQ from '../../src/queries/hr/settings';
import * as staffQ from '../../src/queries/hr/staff';
import * as tallyQ from '../../src/queries/tally/connector';
import * as tallyReleasesQ from '../../src/queries/tally/releases';

/**
 * G5's Phase 5 isolation sweep, the domain's part (docs/runs/phase5/g5-phase5-exit.md point 4):
 * every Phase 5 query read as each role, agent, `system:workers`, a voice session and another
 * company's Accounts on both pools, each DTO's fields against the inventory's list; the exports
 * refused without their grants, in another company and to every agent, and their audit rows; the
 * events and notices; the two files of the phase; and every Phase 5 command in the agent refusal
 * sweep. The tables, views and definers are packages/db's sweep, the routes and pages apps/web's.
 */

const R = PHASE5_RECORDS;

/** As the db sweep does: each principal acts as the fixture's owner, in their team. */
const owner = (role: RoleKey, entityId: number): Principal =>
  principalFor(role, [entityId], { id: R.owner, teamId: ownerTeamOf(entityId) });

interface Who {
  label: string;
  principal: Principal;
}

/** The voice sessions of the people who read costs, rates or pay (SECURITY §3.4). */
const VOICE_ROLES = ['executive', 'accounts', 'hr_admin', 'general_manager'] as const;

/** Every principal the queries are read as, in company 1, and another company's Accounts. */
const WHO: Who[] = [
  ...STAFF_ROLE_KEYS.map((r) => ({ label: r, principal: owner(r, 1) })),
  ...AGENT_ROLE_KEYS.map((r) => ({ label: r, principal: owner(r, 1) })),
  { label: 'system:workers', principal: owner('system:workers', 1) },
  ...VOICE_ROLES.map((r) => ({
    label: `voice:${r}`,
    principal: asVoiceSession(owner(r, 1), newId()),
  })),
  { label: 'accounts of company 2', principal: owner('accounts', 2) },
];

const whoIs = (label: string): Principal => {
  const found = WHO.find((w) => w.label === label);
  if (found === undefined) throw new Error(`no ${label}`);
  return found.principal;
};

const isPerson = (p: Principal): boolean =>
  p.kind === 'user' && !p.roleKey.startsWith('agent:') && !p.roleKey.startsWith('system:');

/** Whether the principal may read a restricted field of the class (its own grants). */
function readsClass(p: Principal, restricted: Phase5Restricted): boolean {
  if (!isPerson(p) && p.kind !== 'voice_session') return false;
  const g = p.permissions;
  if (restricted === 'cost') return hasGrant(g, 'finance.cost.read', 'own');
  if (restricted === 'rate') return hasGrant(g, 'procurement.rate.read', 'own');
  return (
    hasGrant(g, 'hr.incentive.read', 'own') ||
    hasGrant(g, 'hr.incentive.manage', 'own') ||
    hasGrant(g, 'hr.export', 'own')
  );
}

type Ctx = RequestContext;
interface Query {
  dto: keyof typeof PHASE5_DTOS | null;
  run: (ctx: Ctx) => Promise<unknown>;
}

const NOW = new Date('2098-03-01T06:00:00.000Z');

/** A waiting purchase voucher in company 1, so the review queue has a supplier's rate to hide. */
const waitingPurchase = newId();

/** Every Phase 5 read of company 1, on the matrix's records. */
const QUERIES: Readonly<Record<string, Query>> = {
  // TC2
  readTallyCursor: {
    dto: 'TallyCursorDto',
    run: (ctx) => tallyQ.readTallyCursor(ctx, { entityId: 1, company: tallyCompanyOf(1) }),
  },
  readTallyConnectorHealth: {
    dto: 'ConnectorHealth',
    run: (ctx) => tallyQ.readTallyConnectorHealth(ctx, NOW),
  },
  readUnlinkedTallyConnectors: {
    dto: 'UnlinkedConnector',
    run: (ctx) => tallyQ.readUnlinkedTallyConnectors(ctx, NOW),
  },
  readTallyConnectorAlerts: { dto: null, run: (ctx) => tallyQ.readTallyConnectorAlerts(ctx) },
  listTallyConnectors: { dto: 'TallyConnectorDto', run: (ctx) => tallyQ.listTallyConnectors(ctx) },
  listHeldTallySnapshots: {
    dto: 'HeldTallySnapshotDto',
    run: (ctx) => tallyQ.listHeldTallySnapshots(ctx),
  },
  listHeldTallyVouchers: {
    dto: 'HeldTallyVoucherPageDto',
    run: (ctx) => tallyQ.listHeldTallyVouchers(ctx, { snapshotId: R.snapshot }),
  },
  findTallyConnector: { dto: null, run: (ctx) => tallyQ.findTallyConnector(ctx, R.connector) },
  // TC4
  readLatestTallyRelease: {
    dto: 'ConnectorReleaseResponse',
    run: (ctx) => tallyReleasesQ.readLatestTallyRelease(ctx),
  },
  listTallyReleases: {
    dto: 'TallyReleaseDto',
    run: (ctx) => tallyReleasesQ.listTallyReleases(ctx),
  },
  // TC3
  listReconQueue: {
    dto: 'ReconQueuePageDto',
    run: (ctx) => reconciliationQ.listReconQueue(ctx, { entityId: 1 }),
  },
  listLinkedVouchers: {
    dto: 'LinkedVoucherPageDto',
    run: (ctx) => reconciliationQ.listLinkedVouchers(ctx, { entityId: 1 }),
  },
  searchReconTargets: {
    dto: 'ReconCandidateDto',
    run: (ctx) => reconciliationQ.searchReconTargets(ctx, { entityId: 1, number: 'MX' }),
  },
  searchReconOrders: {
    dto: 'ReconOrderSearchDto',
    run: (ctx) => reconciliationQ.searchReconOrders(ctx, { entityId: 1, q: 'matrix' }),
  },
  readReconVoucher: {
    dto: 'ReconVoucherDto',
    run: (ctx) =>
      reconciliationQ.readReconVoucher(ctx, { entityId: 1, voucherId: waitingPurchase }),
  },
  listMoneyToGiveBack: {
    dto: 'MoneyToGiveBackPageDto',
    run: (ctx) => giveBackQ.listMoneyToGiveBack(ctx, { entityId: 1 }),
  },
  readOrderMoney: {
    dto: 'OrderMoneyDto',
    run: (ctx) => giveBackQ.readOrderMoney(ctx, { entityId: 1, orderId: PHASE5_RECORDS.order }),
  },
  countMoneyToGiveBack: {
    dto: 'MoneyToGiveBackCountDto',
    run: (ctx) => giveBackQ.countMoneyToGiveBack(ctx, 1),
  },
  readReceiptRest: {
    dto: 'ReceiptRestDto',
    run: (ctx) => giveBackQ.readReceiptRest(ctx, { entityId: 1, voucherId: PHASE5_RECORDS.sale }),
  },
  listCreditNotesDue: {
    dto: 'CreditNotesDuePageDto',
    run: (ctx) => goodsCreditedQ.listCreditNotesDue(ctx, { entityId: 1 }),
  },
  countCreditNotesDue: {
    dto: 'CreditNotesDueCountDto',
    run: (ctx) => goodsCreditedQ.countCreditNotesDue(ctx, 1),
  },
  readOrderGoodsCredited: {
    dto: 'OrderGoodsCreditedDto',
    run: (ctx) =>
      goodsCreditedQ.readOrderGoodsCredited(ctx, { entityId: 1, orderId: PHASE5_RECORDS.order }),
  },
  readOrdersToFollow: {
    dto: null,
    run: (ctx) => followQ.readOrdersToFollow(ctx, { entityId: 1, afterId: null }),
  },
  readTallyWorkCounts: {
    dto: 'TallyWorkCountsDto',
    run: (ctx) => tallyWorkQ.readTallyWorkCounts(ctx, { entityId: 1 }, NOW),
  },
  readTallyLastRead: {
    dto: 'TallyLastReadDto',
    run: (ctx) => tallyWorkQ.readTallyLastRead(ctx, { entityId: 1 }),
  },
  // FN1
  readOrderPayments: {
    dto: 'OrderPaymentsDto',
    run: (ctx) => orderPaymentsQ.readOrderPayments(ctx, { entityId: 1, orderId: R.order }),
  },
  listPaymentTerms: {
    dto: 'PaymentTermsDto',
    run: (ctx) => orderPaymentsQ.listPaymentTerms(ctx, { entityId: 1 }),
  },
  readOrderProformas: {
    dto: null,
    run: (ctx) => financeDtoQ.readOrderProformas(ctx, 1, R.order),
  },
  readOrderMilestones: {
    dto: null,
    run: (ctx) => financeDtoQ.readOrderMilestones(ctx, 1, R.order),
  },
  readMilestoneTemplates: { dto: null, run: (ctx) => financeDtoQ.readMilestoneTemplates(ctx, 1) },
  loadProformaForPrint: {
    dto: null,
    run: (ctx) => proformaPrintQ.loadProformaForPrint(ctx, R.proforma),
  },
  // FN3
  readAgeing: { dto: 'AgeingDto', run: (ctx) => ageingQ.readAgeing(ctx, { entityId: 1 }, NOW) },
  listPaymentsDue: {
    dto: 'PaymentsDuePageDto',
    run: (ctx) => paymentsDueQ.listPaymentsDue(ctx, { entityId: 1, view: 'all' }, NOW),
  },
  readCustomerDues: {
    dto: 'CustomerDuesDto',
    run: (ctx) => paymentsDueQ.readCustomerDues(ctx, { entityId: 1, accountId: R.account }, NOW),
  },
  readCustomerReach: {
    dto: 'CustomerReachDto',
    run: (ctx) => paymentsDueQ.readCustomerReach(ctx, { entityId: 1, accountIds: [R.account] }),
  },
  listOrderReminders: {
    dto: 'PaymentReminderDto',
    run: (ctx) => remindersQ.listOrderReminders(ctx, { entityId: 1, orderId: R.order }),
  },
  readDueReminders: {
    dto: 'DueReminderDto',
    run: (ctx) => remindersQ.readDueReminders(ctx, { entityId: 1, today: '2098-03-01' }),
  },
  // FN4
  listStockValuationChecks: {
    dto: 'StockValuationCheckPageDto',
    run: (ctx) => stockValuationQ.listStockValuationChecks(ctx, { entityId: 1 }),
  },
  readStockValuationHistory: {
    dto: 'StockValuationHistoryDto',
    run: (ctx) => stockValuationQ.readStockValuationHistory(ctx, { entityId: 1, month: '2090-01' }),
  },
  readMonthStockValue: {
    dto: 'MonthStockValueDto',
    run: (ctx) => stockValuationQ.readMonthStockValue(ctx, { entityId: 1, month: '2098-02' }, NOW),
  },
  // FN5
  countExpenseClaims: {
    dto: 'ExpenseClaimCountsDto',
    run: (ctx) => expenseApprovalQ.countExpenseClaims(ctx, { entityId: 1 }),
  },
  listExpenseClaims: {
    dto: 'ExpenseApprovalPageDto',
    run: (ctx) => expenseApprovalQ.listExpenseClaims(ctx, { entityId: 1, view: 'submitted' }),
  },
  readExpenseClaim: {
    dto: 'ExpenseApprovalClaimDto',
    run: (ctx) => expenseApprovalQ.readExpenseClaim(ctx, { id: R.claim, entityId: 1 }),
  },
  listExpenseReimbursements: {
    dto: 'ExpenseReimbursementListDto',
    run: (ctx) => expenseApprovalQ.listExpenseReimbursements(ctx, { entityId: 1 }),
  },
  previewExpenseReimbursement: {
    dto: 'ExpenseReimbursementPreviewDto',
    run: (ctx) =>
      expenseApprovalQ.previewExpenseReimbursement(ctx, { entityId: 1, month: '2098-02' }, NOW),
  },
  readReimbursementExport: {
    dto: 'ExpenseReimbursementExportDto',
    run: (ctx) =>
      expenseApprovalQ.readReimbursementExport(ctx, { id: R.reimbursement, entityId: 1 }),
  },
  readExpensesToPayExport: {
    dto: 'ExpensesToPayExportDto',
    run: async (ctx) => {
      const month = { entityId: 1, month: '2098-02' };
      const { fingerprint, claimCount, total } = await expenseApprovalQ.previewExpenseReimbursement(
        ctx,
        month,
        NOW,
      );
      return expenseApprovalQ.readExpensesToPayExport(
        ctx,
        { ...month, shown: { fingerprint, claimCount, total } },
        NOW,
      );
    },
  },
  // FN6
  listJobCosts: {
    dto: 'JobCostPageDto',
    run: (ctx) => jobCostsQ.listJobCosts(ctx, { entityId: 1 }, NOW),
  },
  listJobsOverBudget: {
    dto: 'JobsOverBudgetPageDto',
    run: (ctx) => jobCostsQ.listJobsOverBudget(ctx, { entityId: 1 }, NOW),
  },
  getJobCost: {
    dto: 'JobCostSheetDto',
    run: (ctx) => jobCostsQ.getJobCost(ctx, { entityId: 1, orderId: R.dealerOrder }),
  },
  readJobCostSummary: {
    dto: 'JobCostSummaryDto',
    run: (ctx) => jobCostsQ.readJobCostSummary(ctx, { entityId: 1, by: 'segment' }, NOW),
  },
  // HR1
  listEmployees: { dto: 'EmployeePageDto', run: (ctx) => hrQ.listEmployees(ctx, {}) },
  getEmployee: {
    dto: 'EmployeeSheetDto',
    run: (ctx) => hrQ.getEmployee(ctx, { id: R.managedEmployee }),
  },
  getHrChoices: { dto: 'HrChoicesDto', run: (ctx) => hrQ.getHrChoices(ctx, { entityId: 1 }) },
  getLeaveScreen: { dto: 'LeaveScreenDto', run: (ctx) => hrQ.getLeaveScreen(ctx) },
  getLeaveWithdrawal: {
    dto: 'LeaveWithdrawalDto',
    run: (ctx) => hrQ.getLeaveWithdrawal(ctx, { id: R.approvedLeave, lastDayKept: null }),
  },
  listShifts: { dto: 'ShiftListDto', run: (ctx) => hrQ.listShifts(ctx, {}) },
  listLeaveTypes: { dto: 'LeaveTypeListDto', run: (ctx) => hrQ.listLeaveTypes(ctx, {}) },
  listHolidays: { dto: 'HolidayListDto', run: (ctx) => hrQ.listHolidays(ctx, { year: 2098 }) },
  countShiftPeople: { dto: 'ShiftPeopleDto', run: (ctx) => hrSettingsQ.countShiftPeople(ctx) },
  readLeavePreview: {
    dto: 'LeavePreviewDto',
    run: (ctx) =>
      leaveReadsQ.readLeavePreview(ctx, {
        employeeId: R.ownEmployee,
        leaveTypeId: R.leaveType,
        fromDate: '2098-02-03',
        toDate: '2098-02-04',
      }),
  },
  readLeaveRequest: {
    dto: 'LeaveDecisionDto',
    run: (ctx) => hrQ.readLeaveRequest(ctx, { id: R.approvedLeave }),
  },
  readDaysOff: {
    dto: 'DaysOffDto',
    run: (ctx) =>
      leaveReadsQ.readDaysOff(ctx, {
        employeeId: R.ownEmployee,
        fromDate: '2098-02-01',
        toDate: '2098-02-28',
      }),
  },
  readLeaveAway: {
    dto: 'LeaveAwayDto',
    run: (ctx) =>
      leaveReadsQ.readLeaveAway(ctx, {
        entityId: 1,
        fromDate: '2098-02-01',
        toDate: '2098-02-28',
      }),
  },
  listStaff: { dto: 'StaffPageDto', run: (ctx) => staffQ.listStaff(ctx, { view: 'here' }, NOW) },
  readPersonFigures: {
    dto: 'PersonFiguresDto',
    run: (ctx) => staffQ.readPersonFigures(ctx, { employeeId: R.managedEmployee }, NOW),
  },
  // HR2
  readMyAttendanceMonth: {
    dto: 'MyAttendanceMonthDto',
    run: (ctx) => attendanceQ.readMyAttendanceMonth(ctx, { month: '2098-02' }, NOW),
  },
  readTeamAttendanceDay: {
    dto: 'TeamAttendanceDayDto',
    run: (ctx) => attendanceQ.readTeamAttendanceDay(ctx, { entityId: 1, date: '2098-02-02' }, NOW),
  },
  readTeamAttendanceMonth: {
    dto: 'TeamAttendanceMonthDto',
    run: (ctx) => attendanceQ.readTeamAttendanceMonth(ctx, { entityId: 1, month: '2098-02' }, NOW),
  },
  listCheckInsToReview: {
    dto: 'CheckInsToReviewDto',
    run: (ctx) => attendanceQ.listCheckInsToReview(ctx, { entityId: 1 }),
  },
  readAttendanceDayCounts: {
    dto: 'AttendanceDayCountsDto',
    run: (ctx) =>
      attendanceQ.readAttendanceDayCounts(ctx, { entityId: 1, date: '2098-02-02' }, NOW),
  },
  listAttendanceToDecide: {
    dto: 'AttendanceToDecidePageDto',
    run: (ctx) => attendanceToDecideQ.listAttendanceToDecide(ctx, { entityId: 1 }),
  },
  // The owner's own: refused to every principal here, each of whom acts as the owner.
  readAttendanceDecision: {
    dto: 'AttendanceDecisionDto',
    run: (ctx) =>
      attendanceToDecideQ.readAttendanceDecision(
        ctx,
        { entityId: 1, kind: 'correction', id: R.ownCorrection },
        NOW,
      ),
  },
  listRegularisations: {
    dto: 'RegularisationListDto',
    run: (ctx) => attendanceQ.listRegularisations(ctx, { entityId: 1, view: 'waiting' }),
  },
  listAttendanceSites: {
    dto: 'AttendanceSiteListDto',
    run: (ctx) => attendanceQ.listAttendanceSites(ctx, { entityId: 1 }),
  },
  // HR3
  listIncentiveMonths: {
    dto: 'IncentiveMonthsDto',
    run: (ctx) => incentivesQ.listIncentiveMonths(ctx, { entityId: 1 }),
  },
  listIncentiveMonth: {
    dto: 'IncentiveMonthPageDto',
    run: (ctx) => incentivesQ.listIncentiveMonth(ctx, { entityId: 1, month: '2090-01' }),
  },
  readIncentiveStatement: {
    dto: 'IncentiveStatementDto',
    run: (ctx) =>
      incentivesQ.readIncentiveStatement(ctx, {
        entityId: 1,
        month: '2090-01',
        payeeKind: 'person',
        payeeId: R.otherUser,
      }),
  },
  listIncentiveRules: {
    dto: 'IncentiveRuleListDto',
    run: (ctx) => incentivesQ.listIncentiveRules(ctx, { entityId: 1 }),
  },
  readIncentiveMonthSummary: {
    dto: 'IncentiveMonthSummaryDto',
    run: (ctx) => incentivesQ.readIncentiveMonthSummary(ctx, { entityId: 1, month: '2090-01' }),
  },
  listIncentivePayees: {
    dto: 'IncentivePayeePageDto',
    run: (ctx) =>
      incentivesQ.listIncentivePayees(ctx, { entityId: 1, month: '2090-01', kind: 'person' }),
  },
  readOwnIncentiveLines: {
    dto: 'OwnIncentiveLinesDto',
    run: (ctx) => incentivesQ.readOwnIncentiveLines(ctx),
  },
  incentiveMonthsDue: { dto: null, run: (ctx) => incentivesQ.incentiveMonthsDue(ctx, 1, 12) },
  // HR4
  checkSalarySheetMonth: {
    dto: 'SalarySheetCheckDto',
    run: (ctx) => salarySheetsQ.checkSalarySheetMonth(ctx, { entityId: 1, month: '2098-01' }, NOW),
  },
  listSalarySheets: {
    dto: 'SalarySheetMonthPageDto',
    run: (ctx) => salarySheetsQ.listSalarySheets(ctx, { entityId: 1 }, NOW),
  },
  listSalarySheetVersions: {
    dto: 'SalarySheetVersionsDto',
    run: (ctx) => salarySheetsQ.listSalarySheetVersions(ctx, { entityId: 1, month: '2098-01' }),
  },
  readSalarySheet: {
    dto: 'SalarySheetPageDto',
    run: (ctx) => salarySheetsQ.readSalarySheet(ctx, { entityId: 1, sheetId: R.sheet }),
  },
  readSalarySheetStaff: {
    dto: 'SalarySheetStaffDto',
    run: (ctx) => salarySheetsQ.readSalarySheetStaff(ctx, { entityId: 1, month: '2098-01' }),
  },
  readSalarySheetContent: {
    dto: 'SalarySheetContentDto',
    run: (ctx) => salarySheetsQ.readSalarySheetContent(ctx, { entityId: 1, sheetId: R.sheet }),
  },
};

/**
 * The functions of the phase's query files that are not reads a caller makes: SQL builders, pure
 * helpers and the parts of a read the queries above call. Any other export is a query, and the
 * sweep fails until it is in QUERIES.
 */
const NOT_QUERIES = [
  // A filter of facts already read, a month's span, a cursor's SQL and a DTO's mapping.
  'shouldAlertHeldRows',
  'monthSpan',
  'previousMonth',
  'monthEndOf',
  'reminderStepsLiteral',
  'reconQueueQuery',
  'linkedVouchersQuery',
  'moneyToGiveBack',
  'moneyToGiveBackQuery',
  'creditNotesDue',
  'creditNotesDueQuery',
  // The orders a match may name, and what is read of those found.
  'linkableOrder',
  'reconOrders',
  'monthAccrualsSql',
  'milestoneDto',
  'toReimbursementDto',
  // The review queue's guard and its search, which Tally work's counts ask too.
  'requireQueue',
  'namesRecord',
  'salarySheetGuard',
  // Parts of the reads above, given a transaction the read has opened and checked.
  'readClaimants',
  'readReimbursement',
  'readProforma',
  'attendanceMonthTotals',
  'newestIncentives',
  'salarySheetMonth',
  'claimsToPay',
  'claimsPaidMeanwhile',
  'monthChanged',
  'principalNames',
  'readHeldEffect',
  'readMarkedNow',
];

const QUERY_MODULES = {
  ageingQ,
  expenseApprovalQ,
  financeDtoQ,
  jobCostsQ,
  orderPaymentsQ,
  paymentsDueQ,
  proformaPrintQ,
  reconciliationQ,
  remindersQ,
  giveBackQ,
  goodsCreditedQ,
  followQ,
  stockValuationQ,
  tallyWorkQ,
  attendanceQ,
  attendanceToDecideQ,
  hrQ,
  hrSettingsQ,
  incentivesQ,
  leaveReadsQ,
  salarySheetsQ,
  staffQ,
  tallyQ,
  tallyReleasesQ,
};

/** The ids of company 1's Phase 5 records: none reaches a principal acting only in company 2. */
const COMPANY1_IDS = [
  R.order,
  R.dealerOrder,
  R.proforma,
  R.milestone,
  R.ownEmployee,
  R.managedEmployee,
  R.unmanagedEmployee,
  R.claim,
  R.ownCorrection,
  R.sale,
  R.snapshot,
  R.link,
  R.accrual,
  R.sheet,
  R.reimbursement,
];

/** Nothing in a value: null, undefined, an empty list or text, or an object of nothing. */
function isNothing(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.every(isNothing);
  if (typeof value === 'object') return Object.values(value).every(isNothing);
  return false;
}

/** The paths in an answer where a restricted field of the DTO carries something. */
function restrictedFigures(
  answer: unknown,
  dto: keyof typeof PHASE5_DTOS,
  restricted: Phase5Restricted,
): string[] {
  const rule = PHASE5_DTOS[dto]?.restricted?.[restricted];
  if (rule === undefined) return [];
  const keys = new Set(rule.keys);
  const found: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, `${path}[${String(i)}]`);
      });
      return;
    }
    if (v === null || typeof v !== 'object') return;
    const row = v as Record<string, unknown>;
    const applies = rule.rows === undefined || rule.rows(row);
    for (const [k, x] of Object.entries(row)) {
      const at = path === '' ? k : `${path}.${k}`;
      if (applies && keys.has(k) && !isNothing(x)) found.push(at);
      else walk(x, at);
    }
  };
  walk(answer, '');
  return found;
}

/** Every text in an answer that names one of the ids. */
function namesAny(answer: unknown, ids: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      if (ids.some((id) => v.includes(id))) found.push(path);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, `${path}[${String(i)}]`);
      });
      return;
    }
    if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, path === '' ? k : `${path}.${k}`);
    }
  };
  walk(answer, '');
  return found;
}

type Read = { answer: unknown } | { refused: string };

/** A refusal's code: the domain's, or the database's under a definer's check (`42501`). */
function refusalOf(e: unknown): string {
  const domain = (e as { code?: unknown }).code;
  if (typeof domain === 'string' && !/^\d/.test(domain)) return domain;
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : `internal: ${String(e)}`;
}

async function read(who: Principal, pool: SweepPool, name: string): Promise<Read> {
  const query = QUERIES[name];
  if (query === undefined) throw new Error(name);
  return asPrincipalOn(who, pool, (ctx) => query.run(ctx)).then(
    (answer) => ({ answer: JSON.parse(JSON.stringify(answer ?? null)) as unknown }),
    (e: unknown) => ({ refused: refusalOf(e) }),
  );
}

beforeAll(async () => {
  const fx = await entityMatrixFixture();
  expect([fx.ownerId, fx.otherUserId]).toEqual([R.owner, R.otherUser]);
  await asMigrator(async (m) => {
    await m.unsafe(
      `insert into tally_purchase_vouchers (id, entity_id, tally_company, connector_id, guid,
         alter_id, type, type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional,
         payload_json, state, state_changed_at, received_at, updated_at)
       values ($1, 1, $2, $3, $4, 1, 'purchase', 'Purchase', 'G5/P', '2090-01-01', 4321.00, false,
               false, '{}'::jsonb, 'unlinked', now(), now(), now())`,
      [waitingPurchase, tallyCompanyOf(1), R.connector, newId()],
    );
  });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`delete from tally_purchase_vouchers where id = ${waitingPurchase}`;
  });
  await removeEntityMatrixFixture();
  await closeDb();
});

// ---- the queries ---------------------------------------------------------------------------------

describe('every Phase 5 query (completeness guards)', () => {
  it('names every query of the phase’s query files', () => {
    const exported = Object.values(QUERY_MODULES)
      .flatMap((m) => Object.entries(m))
      .filter(([, v]) => typeof v === 'function')
      .map(([k]) => k)
      .filter((k) => !NOT_QUERIES.includes(k))
      .sort();
    expect(exported).toEqual(Object.keys(QUERIES).sort());
  });

  it('lists every field of every DTO the queries answer with, restricted or not', () => {
    const fieldsOf = (schema: z.ZodType): string[] => {
      const out = new Set<string>();
      const walk = (j: unknown, seen: Set<unknown>): void => {
        if (j === null || typeof j !== 'object' || seen.has(j)) return;
        seen.add(j);
        const node = j as Record<string, unknown>;
        if (node.properties !== undefined && typeof node.properties === 'object') {
          for (const [k, v] of Object.entries(node.properties as Record<string, unknown>)) {
            out.add(k);
            walk(v, seen);
          }
        }
        for (const v of Object.values(node)) if (typeof v === 'object') walk(v, seen);
      };
      walk(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }), new Set());
      return [...out].sort();
    };
    const used = new Set(Object.values(QUERIES).flatMap((q) => (q.dto === null ? [] : [q.dto])));
    expect([...used].sort()).toEqual(Object.keys(PHASE5_DTOS).sort());
    for (const [name, dto] of Object.entries(PHASE5_DTOS)) {
      const schema = (contracts as unknown as Record<string, z.ZodType | undefined>)[name];
      if (schema === undefined) throw new Error(`${name} is not in the contracts`);
      expect({ name, fields: fieldsOf(schema) }).toEqual({ name, fields: [...dto.fields].sort() });
      for (const [kind, rule] of Object.entries(dto.restricted ?? {})) {
        expect({ name, kind, unlisted: rule.keys.filter((k) => !dto.fields.includes(k)) }).toEqual({
          name,
          kind,
          unlisted: [],
        });
      }
    }
  });
});

describe('the Phase 5 queries, as every principal on both pools (point 4)', () => {
  for (const pool of SWEEP_POOLS) {
    it.each(WHO.map((w) => [w.label, w] as const))(
      `as %s on ${pool}: refused, or no cost, rate or pay figure without its grant`,
      async (_label, who) => {
        const found: unknown[] = [];
        for (const [name, query] of Object.entries(QUERIES)) {
          const result = await read(who.principal, pool, name);
          if ('refused' in result) {
            // A refusal answers nothing; a bad input or an internal failure would hide a leak.
            if (!['forbidden', 'not_found', '42501'].includes(result.refused)) {
              found.push({ name, refused: result.refused });
            }
            continue;
          }
          if (query.dto !== null) {
            for (const kind of ['cost', 'rate', 'pay'] as const) {
              if (readsClass(who.principal, kind)) continue;
              const paths = restrictedFigures(result.answer, query.dto, kind);
              if (paths.length > 0) found.push({ name, kind, paths });
            }
          }
          if (!who.principal.entityIds.includes(1)) {
            const paths = namesAny(result.answer, COMPANY1_IDS);
            if (paths.length > 0) found.push({ name, line: 'company 1’s record', paths });
          }
          if (name === 'findTallyConnector' && result.answer !== null) {
            found.push({ name, line: 'a connector’s key to a request' });
          }
        }
        expect(found).toEqual([]);
      },
    );
  }

  it('reads each restricted class where its grant is held (positive controls)', async () => {
    const figures = async (label: string, name: string, kind: Phase5Restricted) => {
      const result = await read(whoIs(label), 'app_user', name);
      const dto = QUERIES[name]?.dto;
      if (!('answer' in result) || dto === null || dto === undefined) return [];
      return restrictedFigures(result.answer, dto, kind);
    };
    expect(await figures('accounts', 'listStockValuationChecks', 'cost')).not.toEqual([]);
    expect(await figures('executive', 'getJobCost', 'cost')).not.toEqual([]);
    expect(await figures('executive', 'listReconQueue', 'rate')).not.toEqual([]);
    expect(await figures('hr_admin', 'readIncentiveStatement', 'pay')).not.toEqual([]);
    expect(await figures('hr_admin', 'listIncentiveRules', 'pay')).not.toEqual([]);
    expect(await figures('hr_admin', 'readIncentiveMonthSummary', 'pay')).not.toEqual([]);
    expect(await figures('hr_admin', 'listIncentivePayees', 'pay')).not.toEqual([]);
    expect(await figures('hr_admin', 'readPersonFigures', 'pay')).not.toEqual([]);
    // The same people through a voice session read none of it.
    expect(await figures('voice:accounts', 'listStockValuationChecks', 'cost')).toEqual([]);
    expect(await figures('voice:hr_admin', 'readIncentiveStatement', 'pay')).toEqual([]);
    expect(await figures('voice:hr_admin', 'readPersonFigures', 'pay')).toEqual([]);
  });

  it('shows the review queue’s purchase only to a reader of supplier rates, marked restricted', async () => {
    const saw: string[] = [];
    for (const who of WHO) {
      const result = await read(who.principal, 'app_user', 'listReconQueue');
      if (!('answer' in result)) continue;
      const items = (result.answer as { items: { voucherId: string; restricted: boolean }[] })
        .items;
      const purchase = items.find((i) => i.voucherId === waitingPurchase);
      if (purchase === undefined) continue;
      saw.push(who.label);
      expect({ who: who.label, restricted: purchase.restricted }).toEqual({
        who: who.label,
        restricted: true,
      });
    }
    expect(saw.filter((l) => !readsClass(whoIs(l), 'rate'))).toEqual([]);
    expect(saw).toContain('accounts');
  });
});

// ---- the exports ---------------------------------------------------------------------------------

const byName = commands as Record<string, AnyCommand>;

const EXPORT_INPUTS: Readonly<Record<string, unknown>> = {
  'finance.ageing.export': { entityId: 1, kind: 'all' },
  'finance.expense.reimbursement.export': { id: R.reimbursement, entityId: 1 },
  'finance.expense.to_pay.export': {
    entityId: 1,
    month: '2098-02',
    shown: { fingerprint: 'abcdefghijkl', claimCount: 1, total: '1.00' },
  },
  'hr.salary_sheet.download': { entityId: 1, month: '2098-01', sheetId: R.sheet },
};

async function attempt(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ).then(
    () => undefined,
    (e: unknown) => e,
  );
  return { code: (error as { code?: string } | undefined)?.code, stage: failureOf(error)?.stage };
}

/** Keys an export's audit values never carry: an amount, a rate, a cost, a margin or a phone. */
const AUDIT_FORBIDDEN = [
  'amount',
  'total',
  'grandTotal',
  'paidAmount',
  'amountDue',
  'reimbursementTotal',
  'incentiveAmount',
  'reimbursedAmount',
  'rate',
  'cost',
  'unitCost',
  'margin',
  'phone',
  'mobile',
];

describe('every Phase 5 export (point 4)', () => {
  const started = new Date();

  it('is listed with its input, for people only', () => {
    expect(Object.keys(EXPORT_INPUTS).sort()).toEqual(Object.keys(PHASE5_EXPORTS).sort());
    for (const [name, input] of Object.entries(EXPORT_INPUTS)) {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      expect({
        name,
        peopleOnly: command.peopleOnly,
        valid: command.input.safeParse(input).success,
      }).toEqual({ name, peopleOnly: true, valid: true });
    }
  });

  it.each(Object.keys(EXPORT_INPUTS))(
    '%s: refused without its grants, to every agent and the workers principal, and in another company',
    async (name) => {
      const command = byName[name];
      if (command === undefined) throw new Error(name);
      const input = EXPORT_INPUTS[name];
      const rule = PHASE5_EXPORTS[name]?.holds;
      const refusedTo: string[] = [];
      for (const who of WHO) {
        const holds = ruleHolds(who.principal, rule) && isPerson(who.principal);
        const elsewhere = !who.principal.entityIds.includes(1);
        if (holds && !elsewhere) continue;
        const { code } = await attempt(who.principal, command, input);
        if (code === 'forbidden' || code === 'not_found') refusedTo.push(who.label);
        else
          expect({ name, who: who.label, code }).toEqual({
            name,
            who: who.label,
            code: 'forbidden',
          });
      }
      expect(refusedTo).toEqual(
        expect.arrayContaining([...AGENT_ROLE_KEYS, 'system:workers', 'accounts of company 2']),
      );
    },
  );

  it('writes no amount, rate, cost or phone into any audit row of an export', async () => {
    // A holder's run too, so a granted export's row is read beside the refused ones.
    for (const name of Object.keys(EXPORT_INPUTS)) {
      const command = byName[name];
      if (command === undefined) throw new Error(name);
      await attempt(whoIs('executive'), command, EXPORT_INPUTS[name]);
    }
    const rows = await asMigrator(
      (m) => m<{ command: string; input: unknown; before: unknown; after: unknown }[]>`
        select command, input_json as input, before_json as before, after_json as after
          from audit_logs
         where command = any(${Object.keys(EXPORT_INPUTS)}) and created_at >= ${started}`,
    );
    expect(rows.length).toBeGreaterThan(0);
    const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
    const forbidden = new Set(AUDIT_FORBIDDEN.map(norm));
    const found: unknown[] = [];
    const walk = (v: unknown, path: string, command: string): void => {
      if (Array.isArray(v)) {
        v.forEach((x, i) => {
          walk(x, `${path}[${String(i)}]`, command);
        });
      } else if (v !== null && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (forbidden.has(norm(k))) found.push({ command, path: `${path}.${k}` });
          walk(x, `${path}.${k}`, command);
        }
      }
    };
    for (const row of rows) {
      walk(row.input, 'input', row.command);
      walk(row.before, 'before', row.command);
      walk(row.after, 'after', row.command);
    }
    expect(found).toEqual([]);
  });
});

// ---- events, notices and files -------------------------------------------------------------------

/** What a Phase 5 event, audit value or notice never carries. */
const COST_KEYS = ['cost', 'costs', 'unitCost', 'totalCost', 'margin', 'bosValue', 'tallyValue'];
const RATE_KEYS = ['rate', 'purchaseRate', 'lastPurchaseRate', 'vendorRate'];
const PAY_KEYS = [
  'incentive',
  'incentiveAmount',
  'earned',
  'salary',
  'reimbursedAmount',
  'perUnit',
];
const MONEY_KEYS = ['amount', 'paidAmount', 'total', 'grandTotal', 'amountDue', 'owed', 'applied'];

describe('what Phase 5 writes beside its records: events and notices', () => {
  const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keysOf = (schema: unknown): string[] => {
    const out: string[] = [];
    const walk = (j: unknown): void => {
      if (j === null || typeof j !== 'object') return;
      const node = j as Record<string, unknown>;
      if (node.properties !== undefined && typeof node.properties === 'object') {
        for (const [k, v] of Object.entries(node.properties as Record<string, unknown>)) {
          out.push(k);
          walk(v);
        }
      }
      for (const v of Object.values(node)) if (typeof v === 'object') walk(v);
    };
    walk(schema);
    return [...new Set(out)];
  };

  it('no Phase 5 event carries a cost, a rate or pay, and money only where the inventory names it', () => {
    const events = describeEventCatalogue().events.filter((e) => isPhase5EventType(e.type));
    expect(events.map((e) => e.type).sort()).toEqual(Object.keys(PHASE5_EVENTS).sort());
    const never = new Set([...COST_KEYS, ...RATE_KEYS, ...PAY_KEYS].map(norm));
    const money = new Set(MONEY_KEYS.map(norm));
    for (const event of events) {
      const keys = keysOf(event.payload);
      const allowed = new Set((PHASE5_EVENTS[event.type]?.money ?? []).map(norm));
      expect({
        type: event.type,
        never: keys.filter((k) => never.has(norm(k))),
        money: keys.filter((k) => money.has(norm(k)) && !allowed.has(norm(k))),
      }).toEqual({ type: event.type, never: [], money: [] });
    }
  });

  it('a notice carries ids and codes only: no figure of any kind', () => {
    const keys = keysOf(z.toJSONSchema(NoticePayloadSchema)).map(norm);
    const figures = [...COST_KEYS, ...RATE_KEYS, ...PAY_KEYS, ...MONEY_KEYS].map(norm);
    expect(keys.filter((k) => figures.includes(k))).toEqual([]);
  });
});

describe('the phase’s two files (point 4)', () => {
  const PROFORMA_FILE = '01990000-0000-7000-8000-0000000b01a4';
  const SHEET_FILE = '01990000-0000-7000-8000-0000000b01fb';

  it('no request uploads a salary sheet; a proforma’s PDF only the render worker stores', () => {
    expect(FILE_PURPOSE_RULES.salary_sheet).toEqual({ write: null, read: 'hr.export' });
    expect(UPLOADABLE_PURPOSES).not.toContain('salary_sheet');
    expect(FILE_PURPOSE_RULES.proforma_pdf.write).toEqual({
      permission: 'files.process',
      minScope: 'entity',
    });
    // files.process is the workers principal's alone (platform-only).
    expect(
      [...STAFF_ROLE_KEYS, ...AGENT_ROLE_KEYS]
        .map((r) => principalFor(r, [1]))
        .filter((p) => hasGrant(p.permissions, 'files.process', 'own'))
        .map((p) => p.roleKey),
    ).toEqual([]);
    expect(hasGrant(SYSTEM_MATRIX['system:workers'], 'files.process', 'entity')).toBe(true);
  });

  for (const pool of SWEEP_POOLS) {
    it(`each opens only for its readers (${pool})`, async () => {
      const seen: Record<string, string[]> = { proforma: [], sheet: [] };
      for (const who of WHO) {
        const rows = await asPrincipalOn(
          who.principal,
          pool,
          async ({ tx }) =>
            (await tx.execute(
              sql`select id::text as id from files where id in (${PROFORMA_FILE}::uuid, ${SHEET_FILE}::uuid)`,
            )) as unknown as { id: string }[],
        );
        const ids = rows.map((r) => r.id);
        if (ids.includes(PROFORMA_FILE)) seen.proforma?.push(who.label);
        if (ids.includes(SHEET_FILE)) seen.sheet?.push(who.label);
      }
      const holders = (key: PermissionKey) =>
        WHO.filter(
          (w) =>
            w.principal.entityIds.includes(1) &&
            (isPerson(w.principal) || w.principal.kind === 'voice_session') &&
            hasGrant(w.principal.permissions, key, 'own'),
        ).map((w) => w.label);
      // A proforma's PDF opens to finance.read; the sheet to hr.export alone, never by voice.
      // The workers principal (files.process) stores a proforma's PDF and checks every file but
      // the sheet; it reads the file's row, not a figure.
      expect(
        seen.proforma?.filter(
          (l) => !holders('finance.read').includes(l) && l !== 'system:workers',
        ),
      ).toEqual([]);
      expect(seen.proforma).toContain('accounts');
      expect(seen.sheet?.sort()).toEqual(holders('hr.export').sort());
      expect(seen.sheet).toEqual(expect.arrayContaining(['executive', 'accounts', 'hr_admin']));
    });
  }

  it('refuses a person’s insert of a salary sheet’s file, even with hr.export', async () => {
    const error: unknown = await asPrincipal(whoIs('hr_admin'), ({ tx }) =>
      tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type,
                       size, sha256, created_by)
                     values (${newId()}, 1, 'salary_sheet', 'g5', 'g5/sheet', 'sheet.xlsx',
                             'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                             1, ${'0'.repeat(64)}, ${R.owner})`),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(
      String(
        (error as { cause?: { code?: string }; code?: string } | undefined)?.cause?.code ??
          (error as { code?: string } | undefined)?.code,
      ),
    ).toBe('42501');
  });
});

// ---- every Phase 5 command in the agent refusal sweep ----------------------------------------------

describe('every Phase 5 command is in the agent refusal sweep (point 4)', () => {
  const PHASE5 = Object.values(byName)
    .filter((c) => isPhase5Command(c.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  /** As agent-refusals.test.ts reads a command's restricted keys (`isRestricted`). */
  const restricted = (c: AnyCommand): boolean => {
    const keys = [
      ...(typeof c.permission === 'string' ? [c.permission] : c.permission.keys),
      ...(c.alsoRequires ?? []).map((a) => a.permission),
      ...(c.alsoRequiresByInput?.keys ?? []),
    ];
    return keys.some(
      (k) =>
        (AGENT_FORBIDDEN_PERMISSIONS as readonly PermissionKey[]).includes(k) ||
        k.startsWith('admin.') ||
        k.startsWith('audit.') ||
        k.startsWith('integrations.'),
    );
  };

  it('each is for people only (the sweep’s own list), restricted, or a service command named here', () => {
    expect(PHASE5.length).toBeGreaterThan(55);
    const uncovered = PHASE5.filter(
      (c) => c.peopleOnly !== true && !restricted(c) && !(c.name in PHASE5_SERVICE_COMMANDS),
    ).map((c) => c.name);
    expect(uncovered).toEqual([]);
    expect(
      PHASE5.filter((c) => c.peopleOnly !== true)
        .map((c) => c.name)
        .sort(),
    ).toEqual(Object.keys(PHASE5_SERVICE_COMMANDS).sort());
  });

  it('gives each service command to its named principals only', () => {
    const services = [...AGENT_ROLE_KEYS, 'system:workers', 'system:tally_connector'] as const;
    for (const [name, holders] of Object.entries(PHASE5_SERVICE_COMMANDS)) {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      if (typeof command.permission !== 'string') throw new Error(`${name} asks by its input`);
      const permission = command.permission;
      const held = services.filter((r) =>
        hasGrant(principalFor(r, [1]).permissions, permission, command.minScope ?? 'own'),
      );
      expect({ name, held }).toEqual({ name, held: [...holders] });
    }
  });
});
