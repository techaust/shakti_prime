import {
  NOTICE_TYPES,
  NotificationSettingsDto,
  PushBrowserInput,
  PushSubscriptionDto,
  type NoticeType,
  type NotificationSettingsDto as Settings,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal'>;
type WithCompanies = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The caller's notification settings (Settings › Notifications): every kind of notice with its
 * in-app and push switches, on for a kind they never changed, and their quiet hours, none when
 * they set none.
 */
export async function loadNotificationSettings(ctx: Ctx): Promise<Settings> {
  const p = schema.notificationPreferences;
  const rows = await ctx.tx
    .select({
      type: p.type,
      inApp: p.inApp,
      push: p.push,
      quietFrom: sql<string | null>`to_char(${p.quietFrom}, 'HH24:MI')`,
      quietTo: sql<string | null>`to_char(${p.quietTo}, 'HH24:MI')`,
    })
    .from(p)
    .where(eq(p.userId, ctx.principal.id));
  const quiet = rows.find((r) => r.type === null);
  return NotificationSettingsDto.parse({
    types: NOTICE_TYPES.map((type) => {
      const row = rows.find((r) => r.type === type);
      return { type, inApp: row?.inApp ?? true, push: row?.push ?? true };
    }),
    quietFrom: quiet?.quietFrom ?? null,
    quietTo: quiet?.quietTo ?? null,
  });
}

/** How far back a kind that reached the person still counts as one of theirs. */
const REACHED_WITHIN_DAYS = 90;

/**
 * The kinds of notice that reached the caller lately, in the request's companies. The settings show
 * them beside the kinds the caller's roles bring (`noticeTypesFor()`): a person put on a visit's
 * crew, or whose role changed while a lead is still theirs, is told of things their role does not
 * bring, and must be able to turn those off too.
 */
export async function loadNoticeTypesReached(ctx: WithCompanies): Promise<NoticeType[]> {
  const reached = new Set<string>((await noticeTypesReachedQuery(ctx)).map((r) => r.type));
  return NOTICE_TYPES.filter((type) => reached.has(type));
}

/** `loadNoticeTypesReached()` as a query, for the notifications spike. */
export function noticeTypesReachedQuery(ctx: WithCompanies) {
  const n = schema.notifications;
  return ctx.tx
    .selectDistinct({ type: n.type })
    .from(n)
    .where(
      and(
        eq(n.userId, ctx.principal.id),
        inArray(n.entityId, [...ctx.entityIds]),
        sql`${n.createdAt} > now() - make_interval(days => ${REACHED_WITHIN_DAYS})`,
      ),
    );
}

/**
 * Whether this browser receives the caller's pushes: its address is one of the caller's own
 * browsers (`push_subscriptions_read` shows a person only their own). A browser where another
 * person turned alerts on reads as not subscribed, so Settings offers to turn them on for the
 * person signed in rather than telling them alerts are on (#168 review L4).
 */
export async function loadPushBrowser(ctx: Ctx, rawInput: unknown): Promise<PushSubscriptionDto> {
  const input = parseQueryInput(PushBrowserInput, rawInput, 'notifications.push.browser');
  const s = schema.pushSubscriptions;
  const rows = await ctx.tx
    .select({ id: s.id })
    .from(s)
    .where(and(eq(s.endpoint, input.endpoint), eq(s.userId, ctx.principal.id)))
    .limit(1);
  return PushSubscriptionDto.parse({ subscribed: rows.length > 0 });
}
