import type { EntityChannelDto } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testGstin,
} from '@shakti/db/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import { runCommand } from '../../src/command/run-command';
import { updateEntity } from '../../src/commands/org/update-entity';
import { listEntities } from '../../src/queries/org/list-entities';
import { executeCommand } from '../../src/command/execute';
import { toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { expectHeldToPage } from '../held-to-page';
import { archiveEntityChannel, setEntityChannel } from '../../src/commands/org/channels';
import { listEntityChannels } from '../../src/queries/org/list-channels';

afterAll(closeDb);

describe('org.entity.update', () => {
  it('is denied for a General Manager', async () => {
    const gm = principalFor('general_manager', [1]);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(
          updateEntity,
          { context, audit, outbox },
          { entityId: 1, brandName: 'Shakti Supreme Solar' },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers not_found for an entity outside the request scope', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          updateEntity,
          { context, audit, outbox },
          { entityId: 2, brandName: 'Shakti Motor Pumps Jaipur' },
        ),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('rejects an input that changes nothing or has a bad UPI id', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(updateEntity, { context, audit, outbox }, { entityId: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          updateEntity,
          { context, audit, outbox },
          { entityId: 1, upiId: 'not a upi id' },
        ),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('updates an entity in scope, audits, emits and returns only the DTO', async () => {
    // Entity 1 is shared seed data that an Executive may have edited (GSTIN, UPI); the test
    // asserts relative to what is there and puts the brand name back even if it fails.
    const [before] = await asMigrator(
      (m) =>
        m<
          {
            brand_name: string;
            gstin: string | null;
            upi_id: string | null;
            address_line1: string | null;
            address_line2: string | null;
            city: string | null;
            pin: string | null;
            phone: string | null;
            email: string | null;
            website: string | null;
            bank_details_set: boolean;
          }[]
        >`select brand_name, gstin, upi_id, address_line1, address_line2, city, pin,
                 phone, email, website, bank_details_set
            from entities where id = 1`,
    );
    if (!before) throw new Error('entity 1 is seeded');
    const exec = await createTestPrincipal('executive', [1]);
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    try {
      const dto = await asPrincipal(exec, (context) =>
        runCommand(
          updateEntity,
          { context, audit: recorded, outbox: emitted },
          { entityId: 1, brandName: `${before.brand_name} Solar` },
        ),
      );
      expect(dto).toEqual({
        id: 1,
        code: 'SS',
        legalName: 'Shakti Supreme',
        brandName: `${before.brand_name} Solar`,
        stateCode: '08',
        gstin: before.gstin,
        upiId: before.upi_id,
        addressLine1: before.address_line1,
        addressLine2: before.address_line2,
        city: before.city,
        pin: before.pin,
        phone: before.phone,
        email: before.email,
        website: before.website,
        bankDetailsSet: before.bank_details_set,
      });
      expect(recorded.records).toContainEqual(
        expect.objectContaining({
          command: 'org.entity.update',
          actorPrincipalId: exec.id,
          outcome: 'ok',
        }),
      );
      expect(emitted.records).toEqual([
        expect.objectContaining({ type: 'org.entity.updated', entityId: 1 }),
      ]);
    } finally {
      await asMigrator(
        (m) => m`update entities set brand_name = ${before.brand_name} where id = 1`,
      );
    }
  });
});

describe('org.entity.update: GSTIN and registered address (workshop pack SALE-2)', () => {
  const run = (input: Record<string, unknown>) =>
    createTestPrincipal('executive', [1]).then((exec) =>
      asPrincipal(exec, (context) =>
        runCommand(updateEntity, { context, audit, outbox }, { entityId: 1, ...input }),
      ),
    );

  it('refuses a GSTIN in the wrong shape, of an unknown state, or of another state', async () => {
    await expect(run({ gstin: '08ABCDE1234F1Z' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await expect(run({ gstin: '99ABCDE1234F1ZP' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await expect(run({ stateCode: '39' })).rejects.toMatchObject({ code: 'validation_failed' });
    // Sent together, the two must agree; the input check refuses them before the command runs.
    await expect(run({ gstin: '27ABCDE1234F1Z0', stateCode: '08' })).rejects.toMatchObject({
      code: 'validation_failed',
      details: { issues: [expect.objectContaining({ path: 'gstin' })] },
    });
    // Sent alone, the GSTIN is checked against the state code the company already has (08).
    await expect(run({ gstin: '27ABCDE1234F1Z0' })).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'gstin_state_mismatch' },
    });
    await expect(run({ pin: '012345' })).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('refuses one whose check character is wrong (M3), and names the company that has it (D7)', async () => {
    await expect(run({ gstin: '08ABCDE1234F1Z5' })).rejects.toMatchObject({
      code: 'validation_failed',
      details: { issues: [{ path: 'gstin', message: 'gstin_invalid' }] },
    });
    const { gstin } = testGstin('08');
    const { gstin: other } = testGstin('08');
    const [first, second] = [3, 4];
    const kept = await asMigrator(
      (m) => m<{ id: number; gstin: string | null; state_code: string; legal_name: string }[]>`
        select id, gstin, state_code, legal_name from entities where id in (3, 4) order by id`,
    );
    const set = async (entityId: number, value: string) =>
      asPrincipal(await createTestPrincipal('executive', [entityId]), (context) =>
        runCommand(
          updateEntity,
          { context, audit, outbox },
          { entityId, gstin: value, stateCode: '08' },
        ),
      );
    try {
      await set(first, gstin);
      // Asked from the second company alone, which cannot read the first.
      await expect(set(second, gstin)).rejects.toMatchObject({
        code: 'conflict',
        details: { reason: 'gstin_taken', field: 'gstin', heldBy: kept[0]?.legal_name },
      });
      // The company's own, saved again, is nobody else's.
      await expect(set(first, gstin)).resolves.toMatchObject({ gstin });
      // Both at the same moment: one company has it, and the other is refused.
      const both = await Promise.allSettled([set(first, other), set(second, other)]);
      expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(both.find((r) => r.status === 'rejected')?.reason).toMatchObject({
        code: 'conflict',
        details: { reason: 'gstin_taken' },
      });
    } finally {
      await asMigrator(async (m) => {
        await m`update entities set gstin = null where id in (3, 4)`;
        for (const row of kept) {
          await m`update entities set gstin = ${row.gstin}, state_code = ${row.state_code}
                   where id = ${row.id}`;
        }
      });
    }
  });

  it('records the GSTIN and address, in capitals and trimmed, and audits what changed', async () => {
    const [before] = await asMigrator(
      (m) =>
        m<
          {
            gstin: string | null;
            state_code: string;
            address_line1: string | null;
            address_line2: string | null;
            city: string | null;
            pin: string | null;
          }[]
        >`select gstin, state_code, address_line1, address_line2, city, pin
            from entities where id = 1`,
    );
    if (!before) throw new Error('entity 1 is seeded');
    const exec = await createTestPrincipal('executive', [1]);
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    try {
      const dto = await asPrincipal(exec, (context) =>
        runCommand(
          updateEntity,
          { context, audit: recorded, outbox: emitted },
          {
            entityId: 1,
            gstin: ' 08abcde1234f1z0 ',
            addressLine1: 'Plot 14, Industrial Area',
            addressLine2: null,
            city: 'Jaipur',
            pin: '302013',
          },
        ),
      );
      expect(dto).toMatchObject({
        gstin: '08ABCDE1234F1Z0',
        stateCode: before.state_code,
        addressLine1: 'Plot 14, Industrial Area',
        addressLine2: null,
        city: 'Jaipur',
        pin: '302013',
      });
      expect(recorded.records).toEqual([
        expect.objectContaining({
          command: 'org.entity.update',
          entityId: 1,
          before: {
            gstin: before.gstin,
            addressLine1: before.address_line1,
            addressLine2: before.address_line2,
            city: before.city,
            pin: before.pin,
          },
          after: {
            gstin: '08ABCDE1234F1Z0',
            addressLine1: 'Plot 14, Industrial Area',
            addressLine2: null,
            city: 'Jaipur',
            pin: '302013',
          },
        }),
      ]);
      expect(emitted.records).toEqual([
        expect.objectContaining({
          type: 'org.entity.updated',
          payload: { fields: ['gstin', 'addressLine1', 'addressLine2', 'city', 'pin'], v: 1 },
        }),
      ]);
    } finally {
      await asMigrator(
        (m) => m`update entities
          set gstin = ${before.gstin}, address_line1 = ${before.address_line1},
              address_line2 = ${before.address_line2}, city = ${before.city}, pin = ${before.pin}
          where id = 1`,
      );
    }
  });
});

describe('org.entity.update: how to reach the company (its papers print it)', () => {
  const contact = {
    phone: '0141 234 5678',
    email: ' Office@ShaktiSupreme.in ',
    website: 'https://www.ShaktiSupreme.in/',
  };

  it('is denied for a General Manager, and for a company outside the request', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const other = await createTestPrincipal('executive', [2]);
    for (const [who, code] of [
      [gm, 'forbidden'],
      [other, 'not_found'],
    ] as const) {
      await expect(
        asPrincipal(who, (context) =>
          runCommand(updateEntity, { context, audit, outbox }, { entityId: 1, ...contact }),
        ),
      ).rejects.toMatchObject({ code });
    }
  });

  it('refuses a phone, email or website that reaches nobody', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    for (const wrong of [
      { phone: '12345' },
      { email: 'office at shaktisupreme' },
      { website: 'shakti supreme' },
      { website: 'javascript:alert(1)' },
      { website: `${'a'.repeat(118)}.in` },
    ]) {
      await expect(
        asPrincipal(exec, (context) =>
          runCommand(updateEntity, { context, audit, outbox }, { entityId: 1, ...wrong }),
        ),
        JSON.stringify(wrong),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('records them as they are printed, names them in the event, and clears them', async () => {
    const [before] = await asMigrator(
      (m) => m<{ phone: string | null; email: string | null; website: string | null }[]>`
        select phone, email, website from entities where id = 1`,
    );
    if (!before) throw new Error('entity 1 is seeded');
    const exec = await createTestPrincipal('executive', [1]);
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const run = (input: Record<string, unknown>) =>
      asPrincipal(exec, (context) =>
        runCommand(
          updateEntity,
          { context, audit: recorded, outbox: emitted },
          { entityId: 1, ...input },
        ),
      );
    try {
      expect(await run(contact)).toMatchObject({
        phone: '+911412345678',
        email: 'office@shaktisupreme.in',
        website: 'www.shaktisupreme.in',
      });
      expect(recorded.records[0]).toMatchObject({
        command: 'org.entity.update',
        entityId: 1,
        after: { website: 'www.shaktisupreme.in' },
      });
      expect(Object.keys(recorded.records[0]?.after ?? {})).toEqual(['phone', 'email', 'website']);
      expect(emitted.records).toEqual([
        expect.objectContaining({
          type: 'org.entity.updated',
          payload: { fields: ['phone', 'email', 'website'], v: 1 },
        }),
      ]);
      expect(await run({ phone: null, email: null, website: null })).toMatchObject({
        phone: null,
        email: null,
        website: null,
      });
    } finally {
      await asMigrator(
        (m) => m`update entities set phone = ${before.phone}, email = ${before.email},
                        website = ${before.website} where id = 1`,
      );
    }
  });
});

describe('listEntities', () => {
  it('returns only the entities in scope, as DTOs', async () => {
    const lc = principalFor('tele_caller_lc', [2, 3]);
    const rows = await asPrincipal(lc, listEntities);
    expect(rows.map((r) => r.id)).toEqual([2, 3]);
    for (const row of rows)
      expect(Object.keys(row).sort()).toEqual([
        'addressLine1',
        'addressLine2',
        'bankDetailsSet',
        'brandName',
        'city',
        'code',
        'email',
        'gstin',
        'id',
        'legalName',
        'phone',
        'pin',
        'stateCode',
        'upiId',
        'website',
      ]);
  });
});

describe('org.channel.set: what the form of a number showed (AGENTS.md §5)', () => {
  it('a number a colleague put in its place is waited for, found and told', async () => {
    const [mine, other] = [
      await createTestPrincipal('executive'),
      await createTestPrincipal('executive'),
    ];
    const channel = { entityId: 3, channel: 'ivr' as const };
    const digits = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const [one, two, three] = [`+9180${digits()}`, `+9180${digits()}`, `+9180${digits()}`];
    const page = async (ctx: Parameters<typeof listEntityChannels>[0]) => {
      const row = (await listEntityChannels(ctx, { entityId: 3 })).find((c) => c.channel === 'ivr');
      return {
        numberE164: row?.numberE164 ?? null,
        providerRef: row?.providerRef ?? null,
        dltHeader: row?.dltHeader ?? null,
        verified: (row?.verifiedAt ?? null) !== null,
      };
    };
    const put = (number: string) => ({
      by: other,
      command: setEntityChannel,
      // A long number, as a provider's reference may be.
      input: { ...channel, number, providerRef: '234567890124', verified: true },
    });
    const { told, answer } = await expectHeldToPage({
      reader: mine,
      page,
      first: put(one),
      second: put(two),
      press: (seen) =>
        executeCommand(mine, {}, setEntityChannel, {
          ...channel,
          number: three,
          verified: false,
          seen,
        }),
      record: () =>
        asMigrator(
          (m) =>
            m`select * from entity_channels where entity_id = 3 and channel = 'ivr' order by id`,
        ),
    });
    expect(told).toMatchObject({
      now: { numberE164: one, providerRef: '234567890124', verified: true },
      by: { kind: 'person' },
    });
    expect(answer).toMatchObject({ numberE164: three, isActive: true });
    await executeCommand(mine, {}, archiveEntityChannel, { entityId: 3, channelId: answer.id });
  });

  it('a second number put in its place, while the press waits for the first, does not hide the number', async () => {
    const mine = await createTestPrincipal('executive');
    const others = [await createTestPrincipal('executive'), await createTestPrincipal('executive')];
    const digits = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const [zero, one, two, three] = [0, 1, 2, 3].map(() => `+9180${digits()}`);
    const put = (number: string | undefined) => ({
      entityId: 3,
      channel: 'ivr' as const,
      number: number ?? '',
      verified: false,
    });
    const shown = await executeCommand(mine, {}, setEntityChannel, put(zero));
    const first = await heldCommand(others[0] ?? mine, setEntityChannel, put(one));
    const waitingFor = async (...pids: number[]) => {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity
           where pg_blocking_pids(pid) && ${pids}::int[]`,
      );
      return row?.n;
    };

    // Somebody else has the first row locked for a moment, ahead of the press.
    let release!: () => void;
    const over = new Promise<void>((resolve) => (release = resolve));
    let pid!: (is: number) => void;
    const lockerPid = new Promise<number>((resolve) => (pid = resolve));
    const locker = asMigrator((m) =>
      m.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
        pid(me?.pid ?? 0);
        await tx`select id from entity_channels where id = ${shown.id} for update`;
        await over;
      }),
    );
    const ahead = await lockerPid;
    await vi.waitFor(async () => {
      expect(await waitingFor(first.pid)).toBe(1);
    }, 10_000);
    const press = toldOf(
      executeCommand(mine, {}, setEntityChannel, {
        ...put(three),
        seen: { numberE164: zero ?? '', providerRef: null, dltHeader: null, verified: false },
      }),
    );
    await vi.waitFor(async () => {
      expect(await waitingFor(first.pid, ahead)).toBe(2);
    }, 10_000);

    await first.commit();
    const second = await heldCommand<EntityChannelDto>(
      others[1] ?? mine,
      setEntityChannel,
      put(two),
    );
    release();
    await locker;
    const met = await meets(second, () => press);
    expect(met.other).toMatchObject({
      changed: ['numberE164'],
      now: { numberE164: one },
      by: { kind: 'person' },
    });
    await executeCommand(mine, {}, archiveEntityChannel, { entityId: 3, channelId: met.held.id });
  });
});
