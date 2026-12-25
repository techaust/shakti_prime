import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type IncidentPhoneDto,
  type MobileDeviceListDto,
  type NoticeBatchDto,
  type Principal,
  type PrivacyIncidentDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testPhoneAsRead,
  type TestUser,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import {
  emptyMobileDevice,
  withdrawMobileDeviceEmpty,
} from '../../src/commands/field/empty-device';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { closePrivacyIncident, recordPrivacyIncident } from '../../src/commands/privacy/incidents';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listMobileDevices } from '../../src/queries/field/devices';
import { listPhonePeople } from '../../src/queries/field/phone-people';
import { listNotices } from '../../src/queries/notifications/notices';
import { getIncidentPhone, getPrivacyIncident } from '../../src/queries/privacy/privacy';
import { heldCommand, meets, waitUntilOneWaitsOn } from '../held-command';

// fu-phone-empty, the owner's answers of 23-12-2026 (docs/runs/phase7/fu-phone-empty.md): a lost
// phone is entered in the register of privacy incidents, which only an Executive writes, and the
// incident says by itself when the phone was emptied; a General Manager and a Project Manager reach
// the phones of their own companies' people, and nothing else about them.

afterAll(closeDb);

let engineer: TestUser;
let both: TestUser;
let exec: Principal;
let execTwo: Principal;
let gm: Principal;
let pm: Principal;
beforeAll(async () => {
  engineer = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }], {
    name: 'Naveen Engineer',
  });
  both = await createTestUser([
    { entityId: 1, roleKey: 'field_engineer' },
    { entityId: 2, roleKey: 'field_engineer' },
  ]);
  // People with a role in the database, whom a notice can reach.
  const one = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
  const two = await createTestUser([{ entityId: 2, roleKey: 'executive' }]);
  exec = principalFor('executive', [1], { id: one.id });
  execTwo = principalFor('executive', [2], { id: two.id });
  const manager = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }], {
    name: 'Gauri Manager',
  });
  gm = principalFor('general_manager', [1], { id: manager.id });
  pm = await createTestPrincipal('project_manager', [1, 2]);
});

const run = async <T>(by: Principal, command: AnyCommand, input: unknown): Promise<T> =>
  (await asPrincipal(by, (context) => runCommand(command, { context, audit, outbox }, input))) as T;

const order = async (by: Principal, id: string) =>
  run(by, emptyMobileDevice, { id, confirm: true, seen: await testPhoneAsRead(id) });

const events = (id: string) =>
  asOutboxPublisher(
    (p) => p<{ type: string; entity_id: number; payload_json: Record<string, unknown> }[]>`
      select type, entity_id, payload_json from outbox_events
       where aggregate_id = ${id} order by entity_id`,
  );

const workers = (entityId: number) =>
  principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const notify = (id: string, entityId = 1) =>
  run<NoticeBatchDto>(workers(entityId), notifyEvent, {
    event: 'field.device.empty_asked',
    entityId,
    eventId: newId(),
    phoneId: id,
  });

const entry = (phoneId: string, entityId = 1) => ({
  entityId,
  detectedAt: new Date().toISOString(),
  nature: 'A field phone was reported lost',
  recordsAffected: 0,
  phoneId,
});
const record = (by: Principal, phoneId: string, entityId = 1) =>
  run<{ id: string }>(by, recordPrivacyIncident, entry(phoneId, entityId));

/** The phone hears the order and says it is done, as the auth module writes it. */
const emptied = (id: string, changes: number | null = 3, photos: number | null = 1) =>
  asMigrator(async (m) => {
    await m`update mobile_devices set empty_told_at = now() where id = ${id}`;
    await m`update mobile_devices set emptied_at = now(), emptied_changes = ${changes},
                                      emptied_photos = ${photos}
             where id = ${id}`;
  });

const incident = (by: Principal, incidentId: string) =>
  asPrincipal(by, (ctx): Promise<PrivacyIncidentDto> =>
    getPrivacyIncident(ctx, { entityId: 1, incidentId }),
  );
const phoneFor = (by: Principal, phoneId: string) =>
  asPrincipal(by, (ctx): Promise<IncidentPhoneDto> => getIncidentPhone(ctx, { phoneId }));

describe('an order taken back after the phone was entered in the register', () => {
  const back = (by: Principal, id: string) => run(by, withdrawMobileDeviceEmpty, { id });

  it('is what the entry says, to whoever reads it, until it is given again', async () => {
    const owner = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const phoneId = await createTestMobileDevice(owner.id);
    expect(await order(exec, phoneId)).toMatchObject({ mayRecord: true });
    const { id } = await record(exec, phoneId);
    const waiting = { emptiedAt: null, takenBack: false, personId: owner.id };
    expect((await incident(exec, id)).phone).toEqual(waiting);
    await back(exec, phoneId);
    for (const reads of [exec, gm]) {
      expect((await incident(reads, id)).phone).toEqual({ ...waiting, takenBack: true });
    }
    // Whoever reads the register and not the phones is not told that it was taken back, nor whose
    // phone it is: unknown.
    const reader = principalFor('general_manager', [1], {
      id: gm.id,
      permissions: gm.permissions.filter((g) => g.key !== 'field.device.revoke'),
    });
    expect((await incident(reader, id)).phone).toEqual({ ...waiting, personId: null });
    await order(gm, phoneId);
    expect((await incident(exec, id)).phone).toEqual(waiting);
    await emptied(phoneId);
    expect((await incident(exec, id)).phone).toMatchObject({ takenBack: false });
    expect((await incident(exec, id)).phone?.emptiedAt).not.toBeNull();
  });
});

describe('the notice that a phone is being emptied', () => {
  it('is announced in each company of the request the person works in, unless an Executive asked', async () => {
    const id = await createTestMobileDevice(both.id);
    await order(pm, id);
    expect(await events(id)).toEqual(
      [1, 2].map((entity) => ({
        type: 'field.device.empty_asked',
        entity_id: entity,
        payload_json: { userId: both.id, askedById: pm.id, v: 1 },
      })),
    );
    const other = await createTestMobileDevice(both.id);
    await order(exec, other);
    expect(await events(other)).toEqual([]);
    // A manager of one company tells that company alone.
    const third = await createTestMobileDevice(both.id);
    await order(gm, third);
    expect((await events(third)).map((e) => e.entity_id)).toEqual([1]);
  });

  it('reaches the Executives of the company once, says whose phone and who asked, and stops with the order', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await order(gm, id);
    const batch = await notify(id);
    const told = batch.notices.map((n) => n.userId);
    expect(told).toContain(exec.id);
    for (const not of [execTwo, gm, pm]) expect(told).not.toContain(not.id);
    expect(batch.notices.every((n) => n.type === 'phone_being_emptied')).toBe(true);
    // Another delivery, and another event of the same order, tell nobody again.
    expect((await notify(id)).notices).toEqual([]);

    const page = await asPrincipal(exec, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(page.items.find((n) => n.subjectId === id)).toMatchObject({
      type: 'phone_being_emptied',
      subjectType: 'mobile_device',
      entityId: 1,
      phone: { person: 'Naveen Engineer', askedBy: 'Gauri Manager' },
    });

    const kept = await createTestMobileDevice(engineer.id);
    await order(gm, kept);
    await run(gm, withdrawMobileDeviceEmpty, { id: kept });
    expect((await notify(kept)).notices).toEqual([]);
    // The person does not work in the event's company.
    const again = await createTestMobileDevice(engineer.id);
    await order(gm, again);
    expect((await notify(again, 2)).notices).toEqual([]);
  });
});

describe('privacy.incident.record for a lost phone', () => {
  it('is refused without privacy.write, for a phone with no order, and in a company its person does not work in', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await expect(record(exec, id)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'phone_empty_not_asked' },
    });
    await order(gm, id);
    await expect(record(gm, id)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(record(exec, newId())).rejects.toMatchObject({
      details: { reason: 'field_phone_missing' },
    });
    await expect(record(execTwo, id, 2)).rejects.toMatchObject({
      details: { reason: 'device_outside_scope' },
    });
    await expect(record(execTwo, id, 1)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('says when the phone was emptied by itself, once a phone and company, a closed incident too', async () => {
    const id = await createTestMobileDevice(both.id);
    await order(pm, id);
    expect((await phoneFor(exec, id)).companies).toEqual([{ entityId: 1, incidentId: null }]);
    const made = await record(exec, id);
    const theirs = await record(execTwo, id, 2);
    await expect(record(exec, id)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'privacy_incident_phone_recorded' },
    });
    expect((await phoneFor(exec, id)).companies).toEqual([{ entityId: 1, incidentId: made.id }]);
    const { phone } = await incident(exec, made.id);
    expect(phone).toEqual({ emptiedAt: null, takenBack: false, personId: both.id });
    await run(execTwo, closePrivacyIncident, {
      entityId: 2,
      incidentId: theirs.id,
      note: 'The police were told',
    });
    await emptied(id);
    const [row] = await asMigrator(
      (m) => m<{ at: Date }[]>`select emptied_at as at from mobile_devices where id = ${id}`,
    );
    const at = row?.at.toISOString();
    expect(at).toBeDefined();
    expect((await incident(exec, made.id)).phone).toEqual({ ...phone, emptiedAt: at });
    const [closed] = await asMigrator(
      (m) => m<{ at: Date }[]>`
        select phone_emptied_at as at from privacy_incidents where id = ${theirs.id}`,
    );
    expect(closed?.at.toISOString()).toBe(at);
    const [audited] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs where aggregate_id = ${made.id}`,
    );
    expect(audited?.after).toMatchObject({ lostDeviceId: id });
  });

  it('recorded after the phone was emptied, it holds the time at once', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await order(exec, id);
    await emptied(id);
    const phone = await phoneFor(exec, id);
    expect(phone).toMatchObject({
      personId: engineer.id,
      person: 'Naveen Engineer',
      waiting: null,
    });
    const made = await record(exec, id);
    expect((await incident(exec, made.id)).phone).toEqual({
      emptiedAt: phone.emptiedAt,
      takenBack: false,
      personId: engineer.id,
    });
    expect(phone.emptiedAt).not.toBeNull();
  });

  it('misses nothing when the phone says it is empty while the entry is being made', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await order(exec, id);
    // The entry first: the phone's word waits for it, then finds it.
    const held = await heldCommand<{ id: string }>(exec, recordPrivacyIncident, entry(id), {
      entityIds: [1],
    });
    const met = await meets(held, () => emptied(id));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect((await incident(exec, met.held.id)).phone?.emptiedAt).not.toBeNull();

    // The phone's word first: the entry waits for it, then reads it.
    const other = await createTestMobileDevice(engineer.id);
    await order(exec, other);
    let made: Promise<{ id: string }> | undefined;
    await asMigrator((m) =>
      m.begin(async (t) => {
        await t`update mobile_devices set empty_told_at = now() where id = ${other}`;
        await t`update mobile_devices set emptied_at = now(), emptied_changes = 0,
                       emptied_photos = 0 where id = ${other}`;
        const [me] = await t<{ pid: number }[]>`select pg_backend_pid() as pid`;
        made = record(exec, other);
        await waitUntilOneWaitsOn(me?.pid ?? 0);
      }),
    );
    const { id: second } = await (made as unknown as Promise<{ id: string }>);
    expect((await incident(exec, second)).phone?.emptiedAt).not.toBeNull();
  });

  it('is made once when two Executives answer the same notice at once', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await order(gm, id);
    const held = await heldCommand(exec, recordPrivacyIncident, entry(id), { entityIds: [1] });
    const met = await meets(held, () => record(exec, id));
    expect(met).toMatchObject({ waited: true, refused: 'privacy_incident_phone_recorded' });
  });

  it('an incident of an earlier loss, closed, keeps what it says', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await order(exec, id);
    const first = await record(exec, id);
    await run(exec, closePrivacyIncident, { entityId: 1, incidentId: first.id, note: 'Found' });
    await run(exec, withdrawMobileDeviceEmpty, { id });
    await order(exec, id);
    expect((await phoneFor(exec, id)).companies).toEqual([{ entityId: 1, incidentId: null }]);
    const second = await record(exec, id);
    await emptied(id);
    expect((await incident(exec, first.id)).phone).toMatchObject({
      emptiedAt: null,
      takenBack: false,
    });
    expect((await incident(exec, second.id)).phone?.emptiedAt).not.toBeNull();
  });

  it('its phone is read by the keeper of the register alone, in their company', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await expect(phoneFor(exec, id)).rejects.toMatchObject({
      details: { reason: 'phone_empty_not_asked' },
    });
    await order(gm, id);
    await expect(phoneFor(gm, id)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(phoneFor(exec, newId())).rejects.toMatchObject({
      details: { reason: 'field_phone_missing' },
    });
    // An Executive sees the phones of everyone, and no company of theirs to enter it in.
    expect((await phoneFor(execTwo, id)).companies).toEqual([]);
  });
});

describe('the people whose phones a manager may sign out', () => {
  const people = (by: Principal, input: unknown) =>
    asPrincipal(by, (ctx) => listPhonePeople(ctx, input));

  it('is refused without field.device.revoke', async () => {
    for (const role of ['accounts', 'tele_caller_cc', 'field_engineer', 'hr_admin'] as const) {
      const caller = await createTestPrincipal(role, [1]);
      await expect(people(caller, {})).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('answers the people of the request’s companies who have a phone, by name, with their phones in short and nothing else', async () => {
    const tag = `Phones ${newId().slice(-8)}`;
    const make = (name: string, companies: number[]) =>
      createTestUser(
        companies.map((entityId) => ({ entityId, roleKey: 'field_engineer' as const })),
        { name: `${tag} ${name}` },
      );
    const asha = await make('Asha', [1]);
    const bimal = await make('Bimal', [1, 2]);
    const chandan = await make('Chandan', [2]);
    await make('Dev with no phone', [1]);
    const first = await createTestMobileDevice(asha.id);
    await createTestMobileDevice(asha.id);
    await createTestMobileDevice(bimal.id);
    await createTestMobileDevice(chandan.id);
    await order(gm, first);

    const one = await people(gm, { q: tag });
    expect(one).toEqual({
      items: [
        {
          userId: asha.id,
          name: `${tag} Asha`,
          entityIds: [1],
          phones: 2,
          signedIn: 1,
          emptying: 1,
          lastSeenAt: null,
        },
        {
          userId: bimal.id,
          name: `${tag} Bimal`,
          entityIds: [1],
          phones: 1,
          signedIn: 1,
          emptying: 0,
          lastSeenAt: null,
        },
      ],
      nextCursor: null,
    });
    // Both companies of a Project Manager of two, a page at a time.
    const page = await people(pm, { q: tag, limit: 2 });
    expect(page.items.map((p) => [p.userId, p.entityIds])).toEqual([
      [asha.id, [1]],
      [bimal.id, [1, 2]],
    ]);
    const rest = await people(pm, { q: tag, limit: 2, cursor: page.nextCursor });
    expect(rest.items.map((p) => p.userId)).toEqual([chandan.id]);
    expect(rest.nextCursor).toBeNull();
    // An Executive of one company is not shown another's people either.
    expect((await people(exec, { q: tag })).items.map((p) => p.userId)).toEqual([
      asha.id,
      bimal.id,
    ]);
    // A wildcard typed as text finds nothing by itself.
    expect((await people(pm, { q: `${tag}%` })).items).toEqual([]);
  });

  it('a person’s phones say where the order stands', async () => {
    const owner = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(owner.id);
    const phones = () =>
      asPrincipal(gm, (ctx): Promise<MobileDeviceListDto> =>
        listMobileDevices(ctx, { userId: owner.id }),
      );
    expect((await phones())[0]?.empty).toBeNull();
    await order(gm, id);
    expect((await phones())[0]?.empty).toMatchObject({
      toldAt: null,
      emptied: null,
      mayRecord: false,
    });
    const [seen] = await asPrincipal(exec, (ctx): Promise<MobileDeviceListDto> =>
      listMobileDevices(ctx, { userId: owner.id }),
    );
    expect(seen?.empty?.mayRecord).toBe(true);
    await emptied(id);
    const [last] = await phones();
    expect(last?.empty?.emptied).toMatchObject({ changes: 3, photos: 1 });
    expect(last?.empty?.toldAt).not.toBeNull();
    // A colleague's sign-in on another phone of theirs was emptied: that phone holds nothing either.
    const shared = await createTestMobileDevice(owner.id);
    const colleague = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
    const later = await createTestMobileDevice(colleague.id);
    await asMigrator(async (m) => {
      await m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
               where id = ${shared}`;
      await m`update mobile_devices set signed_in_at = now() + interval '1 second',
                     device_id = (select device_id from mobile_devices where id = ${shared})
               where id = ${later}`;
    });
    const withColleague = async () =>
      (await phones()).filter((phone) => phone.emptiedWithColleague).map((phone) => phone.id);
    expect(await withColleague()).toEqual([]);
    await order(execTwo, later);
    expect(await withColleague()).toEqual([]);
    await emptied(later);
    expect(await withColleague()).toEqual([shared]);
    // Another phone could not count what went: that is not nothing.
    const uncounted = await createTestMobileDevice(owner.id);
    await order(gm, uncounted);
    await emptied(uncounted, null, null);
    expect((await phones()).find((phone) => phone.id === uncounted)?.empty?.emptied).toMatchObject({
      changes: null,
      photos: null,
    });
  });
});
