import { HomeWaitingDto, type HomeWaitingKind } from '@shakti/contracts';
import {
  homeClaimsToPay,
  homeDealersOverLimit,
  homeCreditNotesToWrite,
  homeMoneyToGiveBack,
  homeTallyHeld,
  homeTallyUnmatched,
} from './accounts';
import { homeClaimsToCheck, homeLeaveToDecide } from './answers';
import {
  homeChatsWaiting,
  homeLateCallbacks,
  homeLateFirstCalls,
  homeLeadsWithoutOwner,
  homeNewLeads,
  homeTeamCallsLate,
} from './calls';
import {
  homeLeadsHandedOver,
  homeOrdersPaymentLate,
  homeQuotesToday,
  homeQuotesUnanswered,
} from './converter';
import {
  homeDispatchesToCollect,
  homeDispatchesWithoutEway,
  homePurchaseOrdersLate,
  homePurchaseOrdersToApprove,
} from './goods';
import { homeAttendanceToDecide } from './hr';
import { homeClaimsAtSupplier, homeCountsToCheck, homeDispatchesToSend } from './inventory';
import { homeHeldOrders, homeUnpricedLists } from './orders';
import { homePastDue } from './past-due';
import { homePeople } from './people';
import {
  homeApprovalsToSend,
  homeChecksToSign,
  homePapersToFile,
  homeVisitsToBook,
} from './project-manager';
import { homeLateProjects } from './projects';
import type { HomeCtx } from './waiting';

/**
 * Every kind that can wait for a person, and the one read that counts it, names its first rows and
 * lists it page by page. Home's line and the list it opens both go through here, so the number on
 * the line is the number of the list.
 */
export const HOME_WAITING_READS: Record<
  HomeWaitingKind,
  (ctx: HomeCtx, input: unknown, now: Date) => Promise<HomeWaitingDto>
> = {
  callbacks_late: homeLateCallbacks,
  team_calls_late: homeTeamCallsLate,
  chats_waiting: (ctx, input) => homeChatsWaiting(ctx, input),
  leads_new: homeNewLeads,
  first_calls_late: homeLateFirstCalls,
  leads_without_owner: (ctx, input) => homeLeadsWithoutOwner(ctx, input),
  leads_handed_over: homeLeadsHandedOver,
  quotes_lapsing_today: async (ctx, input, now) => (await homeQuotesToday(ctx, input, now)).waiting,
  quotes_unanswered: homeQuotesUnanswered,
  orders_payment_late: homeOrdersPaymentLate,
  orders_held: homeHeldOrders,
  customers_past_due: homePastDue,
  projects_late: homeLateProjects,
  dispatches_without_eway: (ctx, input) => homeDispatchesWithoutEway(ctx, input),
  dispatches_to_collect: homeDispatchesToCollect,
  purchase_orders_to_approve: homePurchaseOrdersToApprove,
  purchase_orders_late: homePurchaseOrdersLate,
  price_lists_unpriced: homeUnpricedLists,
  people_not_in: async (ctx, input, now) => (await homePeople(ctx, input, now)).notIn,
  leave_to_decide: (ctx, input) => homeLeaveToDecide(ctx, input),
  claims_to_check: (ctx, input) => homeClaimsToCheck(ctx, input),
  // The homes of the work (docs/runs/phase7/vs-home-work.md).
  dispatches_to_send: homeDispatchesToSend,
  counts_to_check: (ctx, input) => homeCountsToCheck(ctx, input),
  claims_at_supplier: (ctx, input) => homeClaimsAtSupplier(ctx, input),
  visits_to_book: homeVisitsToBook,
  checks_to_sign: (ctx, input) => homeChecksToSign(ctx, input),
  approvals_to_send: (ctx, input) => homeApprovalsToSend(ctx, input),
  papers_to_file: (ctx, input) => homePapersToFile(ctx, input),
  tally_records_unmatched: (ctx, input) => homeTallyUnmatched(ctx, input),
  tally_checks_held: (ctx, input) => homeTallyHeld(ctx, input),
  claims_to_pay: (ctx, input) => homeClaimsToPay(ctx, input),
  credit_notes_to_write: (ctx, input) => homeCreditNotesToWrite(ctx, input),
  money_to_give_back: (ctx, input) => homeMoneyToGiveBack(ctx, input),
  dealers_over_limit: homeDealersOverLimit,
  // Without the two counts of its parts, which HR's own part shows.
  attendance_to_decide: async (ctx, input) =>
    HomeWaitingDto.strip().parse(await homeAttendanceToDecide(ctx, input)),
};
