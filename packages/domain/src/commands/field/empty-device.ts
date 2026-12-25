import {
  DomainError,
  EmptyMobileDeviceDto,
  EmptyMobileDeviceInput,
  hasGrant,
  PhoneAsRead,
  WithdrawMobileDeviceEmptyDto,
  WithdrawMobileDeviceEmptyInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';

/**
 * A phone reported lost (fu-phone-empty, docs/07-security.md §2, Mobile): the office signs it out
 * and orders the app to remove everything it keeps, the work not yet sent included. The order
 * stands on the phone's row until the app says it is done (the auth module writes that); until the
 * phone has been told, it can be taken back. Row security reaches the phones `field.device.revoke`
 * reaches, and the guard on the row (`app.mobile_devices_guard_empty()`) holds the order's own
 * rules, whoever writes.
 */

/**
 * The phone as it stands, held until the command ends, so a sign-in, a sign-out, a refresh or the
 * phone's own question waits for the order or comes before it. A phone the caller sees but may not
 * change is refused with where to go for it.
 */
async function lockPhone(ctx: CommandContext, id: string) {
  const d = schema.mobileDevices;
  const [phone] = await ctx.tx
    .select({
      userId: d.userId,
      revokedAt: d.revokedAt,
      emptyAskedAt: d.emptyAskedAt,
      emptyToldAt: d.emptyToldAt,
      emptiedAt: d.emptiedAt,
      changesWaiting: d.commandsWaiting,
      photosWaiting: d.photosWaiting,
      reportedAt: d.statusReportedAt,
    })
    .from(d)
    .where(eq(d.id, id))
    .for('update');
  if (!phone) {
    const [seen] = await ctx.tx.select({ id: d.id }).from(d).where(eq(d.id, id)).limit(1);
    if (seen) {
      throw new DomainError('forbidden', 'the person works in no company of the request', {
        reason: 'device_outside_scope',
      });
    }
    throw new DomainError('not_found', 'no phone with that id', {
      reason: 'field_phone_missing',
    });
  }
  if (phone.emptiedAt !== null) {
    throw new DomainError('conflict', 'the phone has been emptied', { reason: 'phone_emptied' });
  }
  return phone;
}

/** Writes the phone `lockPhone` holds; a row the guard refuses raises its own reason. */
async function writePhone(
  ctx: CommandContext,
  id: string,
  changes: Partial<typeof schema.mobileDevices.$inferInsert>,
): Promise<void> {
  const d = schema.mobileDevices;
  const rows = await ctx.tx.update(d).set(changes).where(eq(d.id, id)).returning({ id: d.id });
  if (rows.length !== 1) throw new DomainError('internal', 'the phone was not written');
}

/**
 * Refuses an order on a phone that a colleague signed in on since: their work is the newest on it,
 * so it is given from their Phones. Their name is said to a caller who has them on that page; to
 * any other, only that it was somebody of another company. The guard trigger holds the rule for a
 * sign-in at this very moment, which then says only that there was one.
 */
async function assertLastPerson(ctx: CommandContext, id: string, userId: string): Promise<void> {
  const [gone] = (await ctx.tx.execute(
    sql`select 1 from app.phones_emptied_with_another(${userId}::uuid) as t(id)
         where t.id = ${id}::uuid`,
  )) as unknown as unknown[];
  if (gone !== undefined) {
    throw new DomainError('conflict', 'the phone was emptied with a colleague’s sign-in', {
      reason: 'phone_emptied',
    });
  }
  const [last] = (await ctx.tx.execute(sql`
    select t.user_id as "userId",
           (select p.display_name from principals p where p.id = t.user_id) as person
      from app.phone_last_person(${id}::uuid) t`)) as unknown as
    { userId: string | null; person: string | null }[] | [];
  if (last === undefined) return;
  throw new DomainError('conflict', 'someone else has signed in on the phone since', {
    ...(last.person === null
      ? { reason: 'phone_used_elsewhere' }
      : { reason: 'phone_used_by_another', heldBy: last.person }),
  });
}

/** The companies of the request the phone's person works in, which row security shows no wider. */
async function companiesOf(ctx: CommandContext, userId: string): Promise<number[]> {
  const r = schema.userEntityRoles;
  const rows = await ctx.tx
    .selectDistinct({ entityId: r.entityId })
    .from(r)
    .where(and(eq(r.userId, userId), inArray(r.entityId, [...ctx.entityIds])));
  return rows.map((row) => row.entityId);
}

/**
 * `field.device.empty`: signs the phone out if it still is signed in, as `field.device.revoke`
 * does, and gives the order. A phone already signed out, by whoever, keeps its own time and reason.
 * A lost phone belongs in each company's register of privacy incidents: whoever may write it is
 * offered the entry on the screen, and for anyone else the people who may are told.
 */
export const emptyMobileDevice = defineCommand({
  name: 'field.device.empty',
  permission: 'field.device.revoke',
  minScope: 'entity',
  peopleOnly: true,
  input: EmptyMobileDeviceInput,
  output: EmptyMobileDeviceDto,
  auditFields: [
    'revokedAt',
    'emptyAskedAt',
    'changesWaiting',
    'photosWaiting',
    'waitingReportedAt',
  ],
  constraintReasons: {
    mobile_devices_used_by_another: 'phone_used_by_another',
    mobile_devices_empty_outside: 'device_outside_scope',
  },
  async handler(ctx, input) {
    const phone = await lockPhone(ctx, input.id);
    if (phone.emptyAskedAt !== null) {
      throw new DomainError('conflict', 'an order stands on the phone', {
        reason: 'phone_empty_asked',
      });
    }
    const d = schema.mobileDevices;
    const [now] = await ctx.tx
      .select({ signedInAt: d.signedInAt })
      .from(d)
      .where(eq(d.id, input.id));
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { signedInAt: now?.signedInAt.toISOString() },
      dto: PhoneAsRead,
      // The auth module writes a sign-in, and nobody of the office.
      by: {},
    });
    await assertLastPerson(ctx, input.id, phone.userId);
    const signsOut = phone.revokedAt === null;
    const mayRecord = hasGrant(ctx.principal.permissions, 'privacy.write', 'entity');
    await writePhone(ctx, input.id, {
      ...(signsOut
        ? { revokedAt: ctx.now, revokedReason: 'revoked', revokedBy: ctx.principal.id }
        : {}),
      emptyAskedAt: ctx.now,
      emptyAskedBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'mobile_device',
      aggregateId: input.id,
      entityId: null,
      before: {
        userId: phone.userId,
        ...(signsOut ? { revokedAt: null } : {}),
        emptyAskedAt: null,
      },
      after: {
        userId: phone.userId,
        ...(signsOut ? { revokedAt: ctx.now } : {}),
        emptyAskedAt: ctx.now,
        // What the office knew was still on it: null when the phone never said.
        changesWaiting: phone.changesWaiting,
        photosWaiting: phone.photosWaiting,
        waitingReportedAt: phone.reportedAt,
      },
    });
    if (!mayRecord) {
      for (const entityId of await companiesOf(ctx, phone.userId)) {
        ctx.emit({
          type: 'field.device.empty_asked',
          entityId,
          aggregateType: 'mobile_device',
          aggregateId: input.id,
          payload: { userId: phone.userId, askedById: ctx.principal.id },
        });
      }
    }
    return {
      id: input.id,
      userId: phone.userId,
      revokedAt: (phone.revokedAt ?? ctx.now).toISOString(),
      emptyAskedAt: ctx.now.toISOString(),
      mayRecord,
    };
  },
});

/**
 * `field.device.empty.withdraw`: takes the order back, for a phone found again. The phone stays
 * signed out. Once the phone has been told it is refused, since it may already be empty.
 */
export const withdrawMobileDeviceEmpty = defineCommand({
  name: 'field.device.empty.withdraw',
  permission: 'field.device.revoke',
  minScope: 'entity',
  peopleOnly: true,
  input: WithdrawMobileDeviceEmptyInput,
  output: WithdrawMobileDeviceEmptyDto,
  auditFields: ['emptyAskedAt'],
  constraintReasons: { mobile_devices_empty_outside: 'device_outside_scope' },
  async handler(ctx, input) {
    const phone = await lockPhone(ctx, input.id);
    if (phone.emptyAskedAt === null) {
      throw new DomainError('not_found', 'no order stands on the phone', {
        reason: 'phone_empty_not_asked',
      });
    }
    if (phone.emptyToldAt !== null) {
      throw new DomainError('conflict', 'the phone has been told', { reason: 'phone_empty_told' });
    }
    await writePhone(ctx, input.id, { emptyAskedAt: null, emptyAskedBy: null });
    ctx.audit({
      aggregateType: 'mobile_device',
      aggregateId: input.id,
      entityId: null,
      before: { userId: phone.userId, emptyAskedAt: phone.emptyAskedAt },
      after: { userId: phone.userId, emptyAskedAt: null },
    });
    return { id: input.id, userId: phone.userId };
  },
});
