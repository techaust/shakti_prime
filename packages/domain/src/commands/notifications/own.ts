import {
  DomainError,
  MarkAllNoticesReadInput,
  MarkNoticesReadInput,
  newId,
  NoticesReadDto,
  NotificationSettingsDto,
  PushSubscribeInput,
  PushSubscriptionDto,
  PushUnsubscribeInput,
  SetNotificationSettingsInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { loadNotificationSettings } from '../../queries/notifications/settings';

/*
 * A person's own notices, settings and browsers (docs/03-roadmap-appendix/phase1.md §8.1). Reading one's own
 * notices needs no permission; changing them is the caller's own profile (`profile.write`, which
 * every staff role holds for themselves), for people only. RLS lets a person reach only their own
 * rows, so someone else's notice answers as if it did not exist.
 */

/**
 * Marks the caller's unread notices among these read, in the request's companies, and answers how
 * many. The rows are taken in the order of their ids, as everybody takes them (`app.end_notice_rows()`),
 * so an act that ends some of them at this moment waits or is waited for, and neither fails.
 */
async function markRead(ctx: CommandContext, which: SQL | undefined): Promise<number> {
  const n = schema.notifications;
  const mine = await ctx.tx
    .select({ id: n.id })
    .from(n)
    .where(
      and(
        eq(n.userId, ctx.principal.id),
        inArray(n.entityId, [...ctx.entityIds]),
        isNull(n.readAt),
        which,
      ),
    )
    .orderBy(asc(n.id))
    .for('update');
  if (mine.length === 0) return 0;
  await ctx.tx
    .update(n)
    .set({ readAt: ctx.now })
    .where(
      inArray(
        n.id,
        mine.map((row) => row.id),
      ),
    );
  ctx.audit({
    aggregateType: 'notice_read',
    aggregateId: newId(),
    entityId: null,
    before: null,
    after: { read: mine.length },
  });
  return mine.length;
}

/** `notifications.notice.read`: the caller's notices, by id, marked read; already read ones stay. */
export const markNoticesRead = defineCommand({
  name: 'notifications.notice.read',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: MarkNoticesReadInput,
  output: NoticesReadDto,
  auditFields: ['read'],
  async handler(ctx, input) {
    return { read: await markRead(ctx, inArray(schema.notifications.id, [...input.ids])) };
  },
});

/**
 * `notifications.notice.read_all`: every notice of the caller in the request's companies that is
 * neither read nor over and that the panel showed (`seenNotices`): those it drew, by id, and those
 * older than all of them where it said that more follow. One that came since was never read, so it
 * stays unread, and nothing is refused for it. Its time alone would not tell: a notice is dated by
 * the start of the work that wrote it, which can be before the newest one on the panel.
 */
export const markAllNoticesRead = defineCommand({
  name: 'notifications.notice.read_all',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: MarkAllNoticesReadInput,
  output: NoticesReadDto,
  auditFields: ['read'],
  async handler(ctx, { seenNotices }) {
    const n = schema.notifications;
    const shown =
      seenNotices === undefined
        ? undefined
        : or(
            inArray(n.id, seenNotices.ids),
            seenNotices.more
              ? sql`(${n.createdAt}, ${n.id}) < (select x.created_at, x.id from notifications x
                                                  where ${inArray(sql`x.id`, seenNotices.ids)}
                                                    and x.user_id = ${ctx.principal.id}::uuid
                                                  order by x.created_at, x.id
                                                  limit 1)`
              : undefined,
          );
    return { read: await markRead(ctx, and(isNull(n.endedAt), shown)) };
  },
});

/**
 * `notifications.preferences.set`: the caller's switches for the kinds of notice they send, and
 * their quiet hours (none when both are null). A kind left out keeps what it had. The page sends
 * every kind it shows, so one that says what the person's settings say already is not a choice, and
 * nothing is stored of it: it goes on following the default. Answers the settings as they now stand.
 */
export const setNotificationSettings = defineCommand({
  name: 'notifications.preferences.set',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: SetNotificationSettingsInput,
  output: NotificationSettingsDto,
  auditFields: ['centreOff', 'pushOff', 'quietFrom', 'quietTo'],
  async handler(ctx, input) {
    const before = await loadNotificationSettings(ctx);
    const user = ctx.principal.id;
    for (const choice of input.types) {
      const now = before.types.find((t) => t.type === choice.type);
      if (now === undefined || (now.inApp === choice.inApp && now.push === choice.push)) continue;
      await ctx.tx.execute(sql`
        insert into notification_preferences (id, user_id, type, in_app, push)
        values (${newId()}::uuid, ${user}::uuid, ${choice.type}, ${choice.inApp}, ${choice.push})
        on conflict on constraint notification_preferences_user_type_unique
        do update set in_app = excluded.in_app, push = excluded.push`);
    }
    await ctx.tx.execute(sql`
      insert into notification_preferences (id, user_id, type, quiet_from, quiet_to)
      values (${newId()}::uuid, ${user}::uuid, null, ${input.quietFrom}::time, ${input.quietTo}::time)
      on conflict on constraint notification_preferences_user_type_unique
      do update set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to`);
    const after = await loadNotificationSettings(ctx);
    // How many kinds are kept out of the centre and not pushed, and the quiet hours.
    const summary = (s: typeof before) => ({
      centreOff: s.types.filter((t) => !t.inApp).length,
      pushOff: s.types.filter((t) => !t.push).length,
      quietFrom: s.quietFrom,
      quietTo: s.quietTo,
    });
    ctx.audit({
      aggregateType: 'notification_settings',
      aggregateId: user,
      entityId: null,
      before: summary(before),
      after: summary(after),
    });
    return after;
  },
});

/**
 * `notifications.push.subscribe`: this browser receives the caller's pushes from now on
 * (`app.claim_push_subscription()`). A browser address another person holds is refused
 * (`push_browser_taken`) and stays theirs, whatever keys come with it; the caller's own is renewed
 * with the browser's keys. Only a push service the app knows is accepted (`isPushServiceEndpoint`,
 * in the input).
 */
export const subscribePush = defineCommand({
  name: 'notifications.push.subscribe',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: PushSubscribeInput,
  output: PushSubscriptionDto,
  auditFields: [],
  unmaskedFields: [
    // The browser's push address and keys, made by the browser and used whole to send.
    'endpoint',
    'keys',
  ],
  constraintReasons: { push_subscriptions_endpoint_unique: 'push_browser_taken' },
  // The browser's address works as a key to its pushes: the audit row records none of it.
  auditInput: () => ({}),
  async handler(ctx, input) {
    const rows = (await ctx.tx.execute(sql`
      select app.claim_push_subscription(${input.endpoint}, ${input.keys.p256dh},
        ${input.keys.auth}, ${input.userAgent ?? null}) as id`)) as unknown as { id: string }[];
    const id = rows[0]?.id;
    if (id === undefined) throw new DomainError('internal', 'the browser was not kept');
    ctx.audit({ aggregateType: 'push_subscription', aggregateId: id, entityId: null });
    return { subscribed: true };
  },
});

/** `notifications.push.unsubscribe`: this browser no longer receives the caller's pushes. */
export const unsubscribePush = defineCommand({
  name: 'notifications.push.unsubscribe',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: PushUnsubscribeInput,
  output: PushSubscriptionDto,
  auditFields: [],
  unmaskedFields: [
    // The browser's push address, matched whole.
    'endpoint',
  ],
  auditInput: () => ({}),
  async handler(ctx, input) {
    const s = schema.pushSubscriptions;
    const rows = await ctx.tx
      .delete(s)
      .where(and(eq(s.endpoint, input.endpoint), eq(s.userId, ctx.principal.id)))
      .returning({ id: s.id });
    for (const row of rows) {
      ctx.audit({ aggregateType: 'push_subscription', aggregateId: row.id, entityId: null });
    }
    return { subscribed: false };
  },
});
