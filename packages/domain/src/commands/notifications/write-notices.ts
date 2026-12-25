import {
  isPhoneNotice,
  newId,
  type NoticePayload,
  type NoticeSubjectType,
  type NoticeType,
  type PushTargetDto,
  type WrittenNoticeDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { choiceFor, pushPlan, type NoticeSettingRow } from '../../notifications/push-plan';

/** One notice to write: for whom, about what, and the reason that makes it one per person. */
export interface NoticeDraft {
  userId: string;
  type: NoticeType;
  subjectType: NoticeSubjectType;
  subjectId: string;
  payload: NoticePayload;
  dedupeKey: string;
  /** Its id, where other drafts name it; a new one when left out. */
  id?: string;
  /** The notice that stands for this one: this one shows nowhere and is not pushed. */
  partOf?: string;
  /** When the thing happened, where that is known better than for the whole call. */
  happenedAt?: Date;
}

interface SettingRow {
  user_id: string;
  type: string | null;
  in_app: boolean;
  push: boolean;
  quiet_from: string | null;
  quiet_to: string | null;
}

interface TargetRow {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** F5: a recipient's live phone with its FCM token (`app.notice_phone_targets()`). */
interface PhoneRow {
  user_id: string;
  push_token: string;
}

const uuidArray = (ids: readonly string[]) => `{${ids.join(',')}}`;

/**
 * Where each person's pushes go (F5): their browsers for every kind, and their live phones for the
 * kinds the field app opens (`PHONE_NOTICE_TYPES`); phones are read only when such a kind is due.
 * A token leaves this module only towards the push sender.
 */
export interface PushTargets {
  for(userId: string, type: NoticeType): PushTargetDto[];
}

export async function pushTargetsOf(
  ctx: CommandContext,
  entityId: number,
  users: readonly string[],
  types: readonly NoticeType[],
): Promise<PushTargets> {
  if (users.length === 0) return { for: () => [] };
  const list = uuidArray(users);
  const [browsers, phones] = await Promise.all([
    ctx.tx.execute(
      sql`select * from app.notice_push_targets(${entityId}::smallint, ${list}::uuid[])`,
    ) as unknown as Promise<TargetRow[]>,
    types.some(isPhoneNotice)
      ? (ctx.tx.execute(
          sql`select user_id, push_token from app.notice_phone_targets(${entityId}::smallint, ${list}::uuid[])`,
        ) as unknown as Promise<PhoneRow[]>)
      : Promise.resolve([] as PhoneRow[]),
  ]);
  return {
    for(userId, type) {
      const own: PushTargetDto[] = browsers
        .filter((b) => b.user_id === userId)
        .map((b) => ({ endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth }));
      if (!isPhoneNotice(type)) return own;
      return [
        ...own,
        ...phones.filter((p) => p.user_id === userId).map((p) => ({ phoneToken: p.push_token })),
      ];
    },
  };
}

/**
 * Writes the notices of one company as the notify worker (`notifications.send`), through
 * `app.write_notices()`: each person's choice for the kind decides whether it shows in the centre
 * (a kind turned off there is written read, so only a repeat is stopped) and whether it is pushed
 * now (`pushPlan`: off, no browser or phone, held in quiet hours, or sent to every browser of
 * theirs and, for the field app's kinds, every live phone of theirs; F5). A
 * notice the person already had for the same reason, or one for someone who may not receive it in
 * the company, is not written and not answered; nor is one that asks for something done already
 * (`app.notice_over()`, asked under the notice locks, so an act going on is waited for). What was
 * done since `happenedAt` counts as done. A notice another stands for is written and not answered.
 * One audit row counts what was written.
 */
export async function writeNotices(
  ctx: CommandContext,
  entityId: number,
  drafts: readonly NoticeDraft[],
  { happenedAt }: { happenedAt?: Date } = {},
): Promise<WrittenNoticeDto[]> {
  if (drafts.length === 0) return [];
  const users = [...new Set(drafts.map((d) => d.userId))];
  const [settings, targets] = await Promise.all([
    ctx.tx.execute(
      sql`select * from app.notice_settings(${entityId}::smallint, ${uuidArray(users)}::uuid[])`,
    ) as unknown as Promise<SettingRow[]>,
    pushTargetsOf(
      ctx,
      entityId,
      users,
      drafts.map((d) => d.type),
    ),
  ]);
  const rows: NoticeSettingRow[] = settings.map((s) => ({
    userId: s.user_id,
    type: s.type,
    inApp: s.in_app,
    push: s.push,
    quietFrom: s.quiet_from,
    quietTo: s.quiet_to,
  }));
  const planned = drafts.map((draft) => {
    const choice = choiceFor(rows, draft.userId, draft.type);
    const reach = targets.for(draft.userId, draft.type);
    const part = draft.partOf !== undefined;
    return {
      draft,
      id: draft.id ?? newId(),
      inApp: choice.inApp && !part,
      push: part ? ('none' as const) : pushPlan(choice, reach.length, ctx.now),
      reach,
    };
  });
  const written = (await ctx.tx.execute(
    sql`select * from app.write_notices(${entityId}::smallint, ${JSON.stringify(
      planned.map((p) => ({
        id: p.id,
        user_id: p.draft.userId,
        type: p.draft.type,
        subject_type: p.draft.subjectType,
        subject_id: p.draft.subjectId,
        payload: p.draft.payload,
        dedupe_key: p.draft.dedupeKey,
        in_app: p.inApp,
        push: p.push === 'send' ? 'pending' : p.push,
        happened_at: (p.draft.happenedAt ?? happenedAt)?.toISOString() ?? null,
        part_of: p.draft.partOf ?? null,
      })),
    )}::jsonb)`,
  )) as unknown as { id: string }[];
  const kept = new Set(written.map((w) => w.id));
  const notices = planned
    .filter((p) => kept.has(p.id) && p.draft.partOf === undefined)
    .map((p) => ({
      id: p.id,
      userId: p.draft.userId,
      type: p.draft.type,
      entityId,
      payload: p.draft.payload,
      subjectId: p.draft.subjectId,
      push: p.push,
      targets: p.push === 'send' ? p.reach : [],
    }));
  if (kept.size > 0) {
    ctx.audit({
      aggregateType: 'notice_batch',
      aggregateId: newId(),
      entityId,
      before: null,
      after: { notices: kept.size },
    });
  }
  return notices;
}
