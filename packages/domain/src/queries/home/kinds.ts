import type { HomeWaitingDto, HomeWaitingKind } from '@shakti/contracts';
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
import { homeHeldOrders, homeUnpricedLists } from './orders';
import { homePastDue } from './past-due';
import { homePeople } from './people';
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
  dispatches_to_collect: (ctx, input) => homeDispatchesToCollect(ctx, input),
  purchase_orders_to_approve: homePurchaseOrdersToApprove,
  purchase_orders_late: homePurchaseOrdersLate,
  price_lists_unpriced: homeUnpricedLists,
  people_not_in: async (ctx, input, now) => (await homePeople(ctx, input, now)).notIn,
  leave_to_decide: (ctx, input) => homeLeaveToDecide(ctx, input),
  claims_to_check: (ctx, input) => homeClaimsToCheck(ctx, input),
};
