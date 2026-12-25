import { newId, type InboundCallRecordDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  PIPELINE_SEED,
  seedCustomerPair,
  stageId,
  testPhone,
  tierId,
  whatsappChannel,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { recordInboundCall } from '../../src/commands/calls/inbound-calls';
import { fileDocument, unfileDocument } from '../../src/commands/documents/documents';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { anonymiseStaleLeads } from '../../src/commands/crm/anonymise-stale-leads';
import { expireWhatsAppMedia } from '../../src/commands/messaging/media-retention';
import { recordInboundWhatsApp } from '../../src/commands/messaging/platform';
import { answerPrivacyRequest } from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { countStaleLeads } from '../../src/queries/crm/stale-leads';
import {
  accounts,
  claimOf,
  customer,
  erase,
  erasureExecutive,
  inHand,
  join,
  placesOf,
  reasonOf,
  rowsOf,
  run,
  undo,
  valuesOf,
  type Customer,
} from './erasure-support';
import {
  age,
  answerOf,
  clean,
  cleanAndMark,
  list,
  LONG_AGO,
  MONTHS,
  windowOf,
  workers,
  type CleanUp,
  type Tx,
} from './retention-support';

/**
 * The clean-up of old customers takes the ones joined into them too (the owner, 23-12-2026;
 * docs/runs/phase7/fu-joined-retention.md): a customer and everyone joined into it are kept
 * together or go together. Each case makes its own customers, joins them with the real command,
 * moves every date back after the join, and judges by its own ids: the definer is called with its
 * own leads alone, so no other file's old lead is touched.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const PIPELINE = PIPELINE_SEED[0]?.id ?? '';

let exec: Principal;

beforeAll(async () => {
  exec = await erasureExecutive();
});

const markOf = async (lead: string): Promise<string | null> =>
  (
    await asMigrator(
      (m) => m<{ reason: string | null }[]>`
        select retention_kept_reason as reason from opportunities where id = ${lead}`,
    )
  )[0]?.reason ?? null;

/** Every value of the customer and its people, its village among them. */
const allOf = (...customers: Customer[]) =>
  customers.flatMap((c) => [...valuesOf(c), c.name.replace('Farm', 'Village')]);

const GONE = { name: '', gstin: null, anonymised: true, archived: true, reached: false };
const byId = (...ids: string[]) => [...ids].sort();

/** Every row of the customers and their people, to show nobody's changed. */
async function everyRow(...customers: Customer[]): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (const c of customers) {
    rows.push(await rowsOf('accounts', 'id', c.account));
    rows.push(await rowsOf('contacts', 'id', c.person));
    rows.push(await rowsOf('contact_phones', 'contact_id', c.person));
    rows.push(await rowsOf('customer_sites', 'id', c.site));
    rows.push(await rowsOf('opportunities', 'id', c.lead));
    rows.push(await rowsOf('activities', 'opportunity_id', c.lead));
    rows.push(await rowsOf('tasks', 'opportunity_id', c.lead));
    rows.push(await rowsOf('audit_logs', 'aggregate_id', c.account));
  }
  return rows;
}

const CHECKED = { verdict: 'not_scanned', sanitising: 'masked', pages: 1 };
const LAST_FOUR = { aadhaar: ['4321'], bankAccount: ['8765'] };

/** The file passed its checks with this result; only their own job may write one otherwise. */
const checks = (file: string, scan: Parameters<Tx['json']>[0]) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update files set status = 'ready', scan_result = ${tx.json(scan)} where id = ${file}`;
    }),
  );

/** What the checks' result says of each file. */
const checksOf = async (...ids: string[]): Promise<unknown[]> =>
  (
    await asMigrator(
      (m) => m<{ scan: unknown }[]>`
        select f.scan_result as scan from files f where f.id = any (${ids}::uuid[])
         order by array_position(${ids}::uuid[], f.id)`,
    )
  ).map((f) => f.scan);

/** The hourly sweep of one company, once the store deleted these files. */
const swept = (...ids: string[]) =>
  asPrincipal(workers, ({ tx }) =>
    tx.execute(sql`select app.erased_files_gone(1::smallint, ${list(ids)}::uuid[])`),
  );

/** A paper of the customer: an upload the checks passed, filed when asked. */
async function paper(accountId: string, name: string, filed: boolean): Promise<string> {
  const begun = await run<{ fileId: string }>(exec, beginUpload, {
    entityId: 1,
    purpose: 'customer_document',
    bucket: 'memory',
    name,
    contentType: 'image/jpeg',
    size: 120,
    sha256: 'b'.repeat(64),
    accountId,
  });
  // What the checks leave: the masked copy, and the last digits of the numbers they hid.
  await checks(begun.fileId, { ...CHECKED, lastFour: LAST_FOUR });
  if (filed) {
    const document = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into documents (id, entity_id, account_id, kind, file_id, sensitive,
                                        filed_by_kind, filed_by)
          values (${document}, 1, ${accountId}, 'identity_proof', ${begun.fileId}, true, 'person', ${exec.id})`;
        await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                                 masked_file_id, created_by)
          values (${newId()}, 1, ${accountId}, ${document}, 'aadhaar', '4321', ${begun.fileId}, ${exec.id})`;
      }),
    );
  }
  return begun.fileId;
}

const fileRows = (...ids: string[]) =>
  asMigrator(
    (m) => m<{ name: string; deleted: boolean; pending: boolean }[]>`
      select f.name, f.deleted_at is not null as deleted, f.bytes_pending as pending
        from files f where f.id = any (${ids}::uuid[]) order by array_position(${ids}::uuid[], f.id)`,
  );
const GONE_FILE = { name: 'Erased file', deleted: true, pending: true };

/** A chat with the customer, and a photo the person sent on it. */
async function chatOf(c: Customer): Promise<{ thread: string; photo: string }> {
  const { channelId } = await whatsappChannel(1);
  const [thread, photo] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                             opportunity_id, last_inbound_at, created_by)
        select ${thread}, 1, ${channelId}, ${c.phone.slice(1)}, ${c.account}, p.id, ${c.lead}, now(), ${exec.id}
          from contact_phones p where p.contact_id = ${c.person}`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_by)
        values (${photo}, 1, 'whatsapp_media', 'memory', ${`1/whatsapp_media/${photo}.jpg`},
                ${`${c.name}.jpg`}, 'image/jpeg', 10, ${'c'.repeat(64)}, 'ready', ${exec.id})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                                              provider_message_id, body_masked, file_id)
        values (${newId()}, 1, ${thread}, 'inbound', 'media', ${`wamid.retention.${thread}`},
                ${`${c.name} here`}, ${photo})`;
    }),
  );
  return { thread, photo };
}

describe('a customer and the ones joined into it go together', () => {
  it('two joined customers go in one call, and nothing of either is left', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    expect((await placesOf(allOf(kept, joined))).length).toBeGreaterThan(5);
    expect(await windowOf(kept.lead)).toBe('stale');
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await accounts(kept.account, joined.account)).toEqual([GONE, GONE]);
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
  });

  it('through a chain of joins, and with two joined into one', async () => {
    const [top, middle, last] = [await customer(), await customer(), await customer()];
    await join(middle.account, last.account);
    await join(top.account, middle.account);
    const [one, first, second] = [await customer(), await customer(), await customer()];
    await join(one.account, first.account);
    await join(one.account, second.account);
    for (const group of [
      [top, middle, last],
      [one, first, second],
    ]) {
      const ids = group.map((c) => c.account);
      await age(...ids);
      expect(await clean(group[0]?.lead ?? '')).toEqual(byId(...group.map((c) => c.lead)));
      expect(await accounts(...ids)).toEqual([GONE, GONE, GONE]);
      expect(await placesOf(allOf(...group))).toEqual([]);
    }
  });

  it('with the same person on both, and not while that person is on a customer outside', async () => {
    const [kept, joined, outside] = [await customer(), await customer(), await customer()];
    const link = (account: string, contact: string) =>
      asMigrator(
        (m) => m`insert into account_contacts (account_id, contact_id, role, created_by)
                 values (${account}, ${contact}, 'family', ${exec.id})`,
      );
    await link(joined.account, kept.person);
    await link(outside.account, kept.person);
    await join(kept.account, joined.account);
    await age(kept.account, joined.account, outside.account);
    const before = await everyRow(kept, joined, outside);
    expect(await clean(kept.lead, joined.lead)).toEqual([]);
    expect(await everyRow(kept, joined, outside)).toEqual(before);
    await asMigrator(
      (m) => m`delete from account_contacts
                where account_id = ${outside.account} and contact_id = ${kept.person}`,
    );
    const theirs = await everyRow(outside);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
    expect(await everyRow(outside)).toEqual(theirs);
  });

  it('though an open card no screen shows still names one joined away', async () => {
    const card = (entityId: number, a: string, b: string) => {
      const [low, high] = [a, b].sort();
      return asMigrator(
        (
          m,
        ) => m`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
                                                   reason, confidence, created_by)
                 values (${newId()}, ${entityId}, 'customer', ${low ?? ''}, ${high ?? ''}, 'phone', 90,
                         ${exec.id})`,
      );
    };
    // The same pair has a card in a second company too; the join closes only the one it came from.
    const [kept, joined] = [await customer(), await customer()];
    await card(2, kept.account, joined.account);
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    // A customer never joined, whose card names one joined into somebody else.
    const [alone, other, away] = [await customer(), await customer(), await customer()];
    await card(1, alone.account, away.account);
    await age(alone.account);
    // Both sides are live: the card is on the screens, and holds.
    expect(await clean(alone.lead)).toEqual([]);
    await join(other.account, away.account);
    expect(await clean(alone.lead)).toEqual([alone.lead]);
    expect((await accounts(other.account, away.account)).map((a) => a.anonymised)).toEqual([
      false,
      false,
    ]);
  });

  it('nor does a card of two leads, one of them put away since; one on the screens holds', async () => {
    const pair = async () => {
      const [live, away] = [await customer(), await customer()];
      const [low, high] = [live.lead, away.lead].sort();
      await asMigrator(
        (m) => m`insert into duplicate_candidates (id, entity_id, kind, opportunity_id,
                                                   other_opportunity_id, reason, confidence, created_by)
                 values (${newId()}, 1, 'lead', ${low ?? ''}, ${high ?? ''}, 'phone', 90, ${exec.id})`,
      );
      await age(live.account, away.account);
      expect(await clean(live.lead)).toEqual([]);
      expect(await clean(away.lead)).toEqual([]);
      await asMigrator(
        (m) => m`update opportunities set archived_at = now() where id = ${away.lead}`,
      );
      await age(away.account);
      return { live, away };
    };
    // The card is on no screen now: neither the live lead nor the one put away is held by it. Two
    // pairs, since the first of a pair to go is put away itself.
    const [first, second] = [await pair(), await pair()];
    expect(await clean(first.live.lead)).toEqual([first.live.lead]);
    expect(await clean(second.away.lead)).toEqual([second.away.lead]);
  });

  it('when the join was undone and made again, and one alone after an undo', async () => {
    const [kept, joined] = [await customer(), await customer()];
    const first = await join(kept.account, joined.account);
    await undo(first.id);
    await age(kept.account);
    const theirs = await everyRow(joined);
    // Apart again, each is judged alone.
    expect(await windowOf(kept.lead)).toBe('stale');
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    expect(await everyRow(joined)).not.toEqual(theirs);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
    const [alone, back] = [await customer(), await customer()];
    await undo((await join(alone.account, back.account)).id);
    await age(alone.account);
    const before = await everyRow(back);
    expect(await clean(alone.lead)).toEqual([alone.lead]);
    expect(await everyRow(back)).toEqual(before);
    expect(await accounts(back.account)).toMatchObject([{ name: back.name, anonymised: false }]);
  });

  it('or not at all: a failure on the joined one takes everything back and is counted once', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    const files = [await paper(kept.account, `Bill ${kept.name}.jpg`, true)];
    await age(kept.account, joined.account);
    const before = [await everyRow(kept, joined), await fileRows(...files)];
    await asMigrator((m) =>
      m.unsafe(`
        create function public.retention_test_refuse_joined() returns trigger language plpgsql as $$
        begin
          if new.id = '${joined.account}'::uuid then raise exception 'refused for %', old.name; end if;
          return new;
        end $$;
        create trigger retention_test_refuse_joined before update on accounts
          for each row execute function public.retention_test_refuse_joined()`),
    );
    try {
      const [row] = (await asPrincipal(workers, ({ tx }) =>
        tx.execute(sql`select app.anonymise_stale_leads(1::smallint, ${MONTHS}, ${list([kept.lead])}::uuid[],
                                                        '{}'::uuid[]) as result`),
      )) as unknown as { result: CleanUp }[];
      expect(row?.result).toEqual({
        leads: [],
        joined: [],
        kept: 0,
        failed: 1,
        unsigned: 0,
        error: 'failed with code P0001',
      });
    } finally {
      await asMigrator((m) =>
        m.unsafe(`drop trigger retention_test_refuse_joined on accounts;
                  drop function public.retention_test_refuse_joined()`),
      );
    }
    expect([await everyRow(kept, joined), await fileRows(...files)]).toEqual(before);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
  });

  it('but never through a lead found on a customer joined away, which no command leaves there', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    const stray = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
               values (${stray}, 1, ${joined.account}, ${PIPELINE}, ${stageId(1, 1)}, ${exec.id})`,
    );
    await age(kept.account, joined.account);
    expect(await windowOf(stray)).not.toBe('stale');
    expect(await windowOf(kept.lead)).not.toBe('stale');
    expect(await clean(stray, kept.lead, joined.lead)).toEqual([]);
    expect((await accounts(kept.account, joined.account)).map((a) => a.anonymised)).toEqual([
      false,
      false,
    ]);
  });
});

describe('a mark that a join ends', () => {
  it('is cleared for the leads the old rule kept for the join itself', async () => {
    const folder = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../packages/db/migrations',
    );
    const file = readdirSync(folder).find((f) => f.endsWith('_fu_joined_retention_rls.sql'));
    if (file === undefined) throw new Error('the migration of this slice is missing');
    const statement = readFileSync(resolve(folder, file), 'utf8')
      .split('--> statement-breakpoint')
      .find((s) => /^update public\.opportunities/m.test(s) && s.includes("'merge'"));
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    // As the rows stood before the migration, in a transaction that is taken back.
    const undone = new Error('taken back');
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`alter table opportunities drop constraint opportunities_retention_kept_reason_check`;
          await tx`update opportunities set retention_kept_at = now(), retention_kept_reason = 'merge'
                    where id = ${kept.lead}`;
          await tx`update opportunities set retention_kept_at = now(), retention_kept_reason = 'won'
                    where id = ${joined.lead}`;
          await tx.unsafe(statement ?? '');
          const rows = await tx<{ reason: string | null; same: boolean }[]>`
            select retention_kept_reason as reason, updated_at = ${LONG_AGO} as same
              from opportunities where id = any (${[kept.lead, joined.lead]}::uuid[])
             order by retention_kept_reason nulls first`;
          expect(rows).toEqual([
            { reason: null, same: true },
            { reason: 'won', same: true },
          ]);
          throw undone;
        }),
      ),
    ).rejects.toBe(undone);
    expect(await markOf(kept.lead)).toBeNull();
    // Nothing writes the old reason any more.
    await expect(
      asMigrator(
        (m) => m`update opportunities set retention_kept_at = now(), retention_kept_reason = 'merge'
                  where id = ${kept.lead}`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'opportunities_retention_kept_reason_check' });
    expect(await windowOf(kept.lead)).toBe('stale');
  });

  it('is cleared when the joined one brings a lead where there was none; a won one stays', async () => {
    const [kept, joined] = [await customer(), await customer({ entityId: 2 })];
    const qualified = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${kept.account}, 2, ${exec.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${joined.account}, 1, ${exec.id})`;
      }),
    );
    await age(kept.account);
    expect(await clean(kept.lead)).toEqual([]);
    expect(await markOf(kept.lead)).toBe('customer');
    expect(await windowOf(kept.lead)).toBe('passed by');
    const own = await customer();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, qualified_at,
                                            retention_kept_at, retention_kept_reason, created_by)
          values (${qualified}, 1, ${own.account}, ${PIPELINE}, ${stageId(1, 1)}, now(), now(),
                  'qualified', ${exec.id})`;
      }),
    );
    await join(own.account, (await customer()).account);
    expect(await markOf(qualified)).toBe('qualified');
    await join(kept.account, joined.account);
    expect(await markOf(kept.lead)).toBeNull();
    await age(kept.account, joined.account);
    expect(await windowOf(kept.lead)).toBe('stale');
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
  });
});

describe('what is already erased does not hold the rest', () => {
  /** The audit rows about a record as they stand, with the version Postgres gives each row. */
  const auditOf = (...ids: string[]) =>
    asMigrator(
      (m) => m`select id, xmin::text as version, input_json, before_json, after_json from audit_logs
                where aggregate_id = any (${ids}::text[]) order by id`,
    );

  it('nor an erased lead of a customer: the idle one goes, the erased one is not written again', async () => {
    const c = await customer();
    const erased = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, anonymised_at,
                                         archived_at, created_by)
        values (${erased}, 1, ${c.account}, ${PIPELINE}, ${stageId(1, 1)}, now(), now(), ${exec.id})`,
    );
    await age(c.account);
    const before = await rowsOf('opportunities', 'id', erased);
    expect(await clean(c.lead)).toEqual([c.lead]);
    expect(await rowsOf('opportunities', 'id', erased)).toEqual(before);
    expect(await accounts(c.account)).toEqual([GONE]);
    expect(await placesOf(allOf(c))).toEqual([]);
  });

  it('nor a joined customer an erasure blanked: the rest goes when due, that part is left as it is', async () => {
    const [stays, asks] = [await customer(), await customer()];
    await join(stays.account, asks.account);
    await erase({ kind: 'contact', id: asks.person });
    expect((await accounts(asks.account))[0]).toMatchObject({ name: '', anonymised: true });
    // The erasure is a change like any other: nobody goes before the period is over again.
    expect(await clean(stays.lead)).toEqual([]);
    await age(stays.account, asks.account);
    // The blanked customer's own row is newer than all else, and holds nothing.
    await asMigrator((m) => m`update accounts set updated_at = now() where id = ${asks.account}`);
    const theirs = async () => [
      await rowsOf('accounts', 'id', asks.account),
      await rowsOf('opportunities', 'id', asks.lead),
      await rowsOf('customer_sites', 'id', asks.site),
      await rowsOf('contacts', 'id', asks.person),
      await auditOf(asks.account, asks.lead, asks.person),
    ];
    const before = await theirs();
    expect(await clean(stays.lead)).toEqual([stays.lead]);
    expect(await theirs()).toEqual(before);
    expect((await accounts(stays.account))[0]).toMatchObject({ name: '', anonymised: true });
    expect(await placesOf(allOf(stays, asks))).toEqual([]);
  });
});

describe('what the record says of the ones joined', () => {
  it('names each joined customer it cleaned: not the one kept, nor one never joined', async () => {
    const [top, middle, last, alone] = [
      await customer(),
      await customer(),
      await customer(),
      await customer(),
    ];
    await join(middle.account, last.account);
    await join(top.account, middle.account);
    await age(top.account, middle.account, last.account, alone.account);
    const answer = await answerOf([top.lead, alone.lead]);
    expect(answer.leads.map((l) => l.id).sort()).toEqual(
      byId(top.lead, middle.lead, last.lead, alone.lead),
    );
    expect([...answer.joined].sort()).toEqual(byId(middle.account, last.account));
  });

  it('nor one an erasure blanked before, nor anybody of a group that is kept', async () => {
    const [stays, asks, idle] = [await customer(), await customer(), await customer()];
    await join(stays.account, asks.account);
    await join(stays.account, idle.account);
    await erase({ kind: 'contact', id: asks.person });
    expect((await answerOf([stays.lead], [stays.lead])).joined).toEqual([]);
    await age(stays.account, asks.account, idle.account);
    expect((await answerOf([stays.lead])).joined).toEqual([idle.account]);
  });

  it('writes one audit row for each, with the time alone, and counts leads as leads', async () => {
    const [kept, joined, plain] = [await customer(), await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account, joined.account, plain.account);
    // The period ended for these an hour ago, so the window from two hours before it is theirs.
    const [from] = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update opportunities
                    set updated_at = now() - make_interval(months => ${MONTHS}) - interval '1 hour'
                  where id = any (${[kept.lead, joined.lead, plain.lead]}::uuid[])`;
        return tx<{ at: string }[]>`
          select to_char((now() - make_interval(months => ${MONTHS}) - interval '2 hours')
                           at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at`;
      }),
    );
    const input = { entityId: 1, after: { at: from?.at ?? '', id: newId() } };
    const mine = byId(kept.lead, joined.lead, plain.lead);
    // A chat of nobody's that another test dated long ago is due too: it goes first, so that the
    // counts of this night are its own.
    await asPrincipal(workers, (context) =>
      context.tx.execute(
        sql`select app.anonymise_stale_chats(1::smallint, ${MONTHS}::integer, 500)`,
      ),
    );
    const before = await everyRow(kept, joined, plain);
    const dry = await asPrincipal(workers, (context) => countStaleLeads(context, input));
    expect(dry).toEqual({ entityId: 1, examined: 3, stale: 3, chats: 0, next: null });
    expect(await everyRow(kept, joined, plain)).toEqual(before);

    let requestId = '';
    const batch = await asPrincipal(workers, (context) => {
      requestId = context.requestId;
      return runCommand(anonymiseStaleLeads, { context, audit, outbox }, input);
    });
    expect(batch).toEqual({
      entityId: 1,
      examined: 3,
      anonymised: 3,
      joinedCustomers: 1,
      kept: 0,
      failedCustomers: 0,
      chats: 0,
      failedChats: 0,
      unsigned: 0,
      next: null,
    });
    const rows = await asMigrator(
      (m) => m<{ type: string; id: string; entity: number; before: unknown; after: object }[]>`
        select aggregate_type as type, aggregate_id as id, entity_id as entity, before_json as before,
               after_json as after
          from audit_logs where request_id = ${requestId}`,
    );
    expect(rows.map((r) => `${r.type} ${r.id}`).sort()).toEqual(
      [...mine.map((id) => `opportunity ${id}`), `customer ${joined.account}`].sort(),
    );
    for (const row of rows) {
      expect(row).toMatchObject({
        entity: 1,
        before: { anonymisedAt: null },
        after: { anonymisedAt: expect.any(String) as string },
      });
      expect(Object.keys(row.after)).toEqual(['anonymisedAt']);
    }
    const [night] = await asMigrator(
      (m) => m<{ leads: number }[]>`
        select rows_affected::int as leads from retention_runs
         where job = 'leads-anonymise' order by started_at desc, id desc limit 1`,
    );
    expect(night?.leads).toBe(3);
    // Another night finds nobody, and records nothing more.
    expect(
      await asPrincipal(workers, (context) =>
        runCommand(anonymiseStaleLeads, { context, audit, outbox }, input),
      ),
    ).toMatchObject({ examined: 0, anonymised: 0, joinedCustomers: 0 });
    expect(await placesOf(allOf(kept, joined, plain))).toEqual([]);
  });
});

describe('what keeps one of them keeps them all', () => {
  /** Kept whole: nobody blanked, every name still there, the lead marked with the reason. */
  async function keptWhole(reason: string, ...group: Customer[]): Promise<void> {
    const ids = group.map((c) => c.account);
    await age(...ids);
    const before = await accounts(...ids);
    const lead = group[0]?.lead ?? '';
    expect(await windowOf(lead)).toBe('kept');
    expect(await clean(...group.map((c) => c.lead))).toEqual([]);
    expect(await markOf(lead)).toBe(reason);
    expect(await accounts(...ids)).toEqual(before);
    expect(before.map((a) => [a.name, a.anonymised])).toEqual(group.map((c) => [c.name, false]));
    for (const c of group) {
      expect(await rowsOf('contact_phones', 'contact_id', c.person)).toHaveLength(1);
    }
  }

  /** The item any product of these tests is; made once, with a pair's own records. */
  let product: string | undefined;
  async function productOf(accountId: string): Promise<void> {
    if (product === undefined) {
      const pair = await seedCustomerPair();
      const [row] = await asMigrator(
        (m) => m<{ item: string }[]>`
          select item_id as item from serials where account_id = ${pair.kept.accountId} limit 1`,
      );
      product = row?.item ?? '';
    }
    const item = product;
    await asMigrator(
      (
        m,
      ) => m`insert into serials (id, entity_id, item_id, serial_no, state, account_id, delivered_at, created_by)
        values (${newId()}, 1, ${item}, ${`RETAIN-${newId()}`}, 'with_customer', ${accountId}, ${LONG_AGO},
                ${exec.id})`,
    );
  }
  async function quoteOf(c: Customer): Promise<void> {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const prices = newId();
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
          select ${prices}, ${tierId('retail')}, 1, coalesce(max(version), 0) + 1, '2090-01-01', now()
            from price_lists where tier_id = ${tierId('retail')}`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                     price_list_id, scheme, place_of_supply_state, supply_kind,
                                     valid_until, state, subtotal, cgst, sgst, igst, tax_total,
                                     round_off, grand_total, created_by)
          values (${newId()}, 1, ${`RET/Q/${c.lead}`}, '2000-01', ${c.lead}, ${c.account},
                  ${tierId('retail')}, ${prices}, 'none', '08', 'intra', '2001-03-01', 'expired',
                  0, 0, 0, 0, 0, 0, 0, ${exec.id})`;
      }),
    );
  }
  async function orderOf(accountId: string): Promise<void> {
    await asMigrator(
      (
        m,
      ) => m`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, place_of_supply_state,
                                        supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                                        grand_total, created_by)
        values (${newId()}, 1, ${`RET/SO/${accountId}`}, '2000-01', ${accountId}, ${tierId('retail')}, '08',
                'intra', 0, 0, 0, 0, 0, 0, 0, ${exec.id})`,
    );
  }

  it('a product with a serial number or a warranty claim, joined or not', async () => {
    const [bought, claimed] = [await customer(), await customer()];
    await productOf(bought.account);
    await keptWhole('product', bought);
    await claimOf(claimed.account);
    await keptWhole('product', claimed);
    for (const side of [0, 1]) {
      const pair = [await customer(), await customer()] as const;
      await (side === 0 ? productOf(pair[1].account) : claimOf(pair[0].account));
      await join(pair[0].account, pair[1].account);
      await keptWhole('product', ...pair);
    }
  });

  it('an order or a quote of either', async () => {
    for (const side of [0, 1] as const) {
      const ordered = [await customer(), await customer()] as const;
      await orderOf(ordered[side].account);
      await join(ordered[0].account, ordered[1].account);
      await keptWhole('order', ...ordered);
      const quoted = [await customer(), await customer()] as const;
      await quoteOf(quoted[side]);
      await join(quoted[0].account, quoted[1].account);
      await keptWhole('quote', ...quoted);
    }
  });

  it('a dealer’s credit left on the joined one, whose dealer had their own', async () => {
    const pair = [await customer(), await customer()] as const;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const c of pair) {
          await tx`update accounts set type = 'dealer' where id = ${c.account}`;
          await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
            values (${newId()}, 1, ${c.account}, 100, '2001-01-01', ${exec.id})`;
        }
      }),
    );
    await join(pair[0].account, pair[1].account);
    // The kept one is no dealer any more and has no entry of its own.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from dealer_outstanding where account_id = ${pair[0].account}`;
        await tx`update accounts set type = 'farm' where id in (${pair[0].account}, ${pair[1].account})`;
      }),
    );
    await keptWhole('dealer_credit', ...pair);
  });

  it('a company that knows any of them and has no lead of any of them', async () => {
    const pair = [await customer(), await customer()] as const;
    // Both are known to company 2, so the joined one's relationship stays on it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const c of pair) {
          await tx`insert into account_entities (id, account_id, entity_id, created_by)
            values (${newId()}, ${c.account}, 2, ${exec.id})`;
        }
      }),
    );
    await join(pair[0].account, pair[1].account);
    await asMigrator(
      (m) =>
        m`delete from account_entities where account_id = ${pair[0].account} and entity_id = 2`,
    );
    await keptWhole('customer', ...pair);
  });
});

describe('a newer contact with any of them', () => {
  /** Each kind of contact, made today on a lead; the customer it is on now is the kept one. */
  const CONTACTS: Record<string, (lead: string, person: string) => Promise<unknown>> = {
    note: (lead) =>
      asMigrator(
        (m) => m`insert into activities (id, entity_id, opportunity_id, account_id, type, body,
                                         actor_principal_id)
          select ${newId()}, 1, o.id, o.account_id, 'note', 'Asked again', ${exec.id}
            from opportunities o where o.id = ${lead}`,
      ),
    call: (lead) =>
      asMigrator(
        (
          m,
        ) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                    disposition_id, attempt_no, started_at)
          select ${newId()}, 1, ${lead}, ${exec.id}, 'outbound', 'manual', d.id, 1, now()
            from call_dispositions d where d.entity_id is null and d.segment is null limit 1`,
      ),
    chat: async (lead, person) => {
      const { channelId } = await whatsappChannel(1);
      return asMigrator(
        (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                               contact_phone_id, opportunity_id, last_inbound_at, created_by)
          select ${newId()}, 1, ${channelId}, substr(p.e164, 2), o.account_id, p.id, o.id, now(), ${exec.id}
            from opportunities o join contact_phones p on p.contact_id = ${person}
           where o.id = ${lead}`,
      );
    },
    task: (lead) =>
      asMigrator(
        (
          m,
        ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at,
                                    created_by)
          select ${newId()}, 1, o.id, o.account_id, ${exec.id}, 'callback', now(), ${exec.id}
            from opportunities o where o.id = ${lead}`,
      ),
  };

  it.each(Object.keys(CONTACTS))(
    'a %s of either: nobody goes, nobody’s rows change',
    async (kind) => {
      for (const side of [0, 1] as const) {
        const pair = [await customer(), await customer()] as const;
        await join(pair[0].account, pair[1].account);
        await age(pair[0].account, pair[1].account);
        await CONTACTS[kind]?.(pair[side].lead, pair[side].person);
        const before = await everyRow(...pair);
        expect(await windowOf(pair[0].lead)).toBe('neither');
        expect(await clean(pair[0].lead, pair[1].lead)).toEqual([]);
        expect(await everyRow(...pair)).toEqual(before);
      }
    },
  );

  it('a change of the joined customer’s own row counts for all', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account);
    expect(await clean(kept.lead, joined.lead)).toEqual([]);
    await age(joined.account);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
  });

  it('a person’s request in hand, or logged within the period, joined or not', async () => {
    const [alone, asked] = [await customer(), await customer()];
    const pair = [await customer(), await customer()] as const;
    await join(pair[0].account, pair[1].account);
    const cases: [Customer[], { kind: string; id: string }][] = [
      [[alone], { kind: 'contact', id: alone.person }],
      [[asked], { kind: 'lead', id: asked.lead }],
      [[...pair], { kind: 'contact', id: pair[1].person }],
    ];
    for (const [group, subject] of cases) {
      const lead = group[0]?.lead ?? '';
      const ids = group.map((c) => c.account);
      const requestId = await inHand('grievance', subject);
      await age(...ids);
      // Old, and still in hand.
      expect(await windowOf(lead)).toBe('neither');
      expect(await clean(lead)).toEqual([]);
      await run(exec, answerPrivacyRequest, {
        entityId: 1,
        requestId,
        answer: 'Told them by letter',
      });
      // Answered, and logged this month.
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update privacy_requests set created_at = now() where id = ${requestId}`;
        }),
      );
      expect(await clean(lead)).toEqual([]);
      await age(...ids);
      expect(await clean(lead)).toEqual(byId(...group.map((c) => c.lead)));
      expect((await accounts(...ids)).every((a) => a.anonymised)).toBe(true);
    }
  });
});

describe('a machine’s touch is no contact', () => {
  it('the next night finds the next customers due, whatever the jobs changed on their rows', async () => {
    const groups = [];
    for (let i = 0; i < 2; i += 1) {
      const [kept, joined] = [await customer(), await customer()];
      const chat = await chatOf(joined);
      const deleted = await paper(joined.account, 'Bill.jpg', true);
      await asMigrator(async (m) => {
        await m`update files set deleted_at = now(), bytes_pending = true where id = ${deleted}`;
        await m`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, direction,
                                            series, purpose, status, started_at, caller_id)
          select ${newId()}, 1, ${joined.lead}, p.id, 'outbound', '140', 'promotional', 'completed', now(), ${exec.id}
            from contact_phones p where p.contact_id = ${joined.person}`;
      });
      await join(kept.account, joined.account);
      await age(kept.account, joined.account);
      groups.push({ kept, joined, chat, deleted });
    }
    const [first, next] = groups;
    if (!first || !next) throw new Error('two groups');
    // The first night takes the first; its own writes are on its own rows.
    expect(await clean(first.kept.lead)).toEqual(byId(first.kept.lead, first.joined.lead));
    // Between the nights the jobs work on the next ones' rows: the sweep of deleted bytes, the
    // checks, a recording's text that never came, the platform on the chat, the score, the search
    // for duplicates.
    await swept(next.deleted);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update documents set updated_at = now() where account_id = ${next.joined.account}`;
        await tx`update provider_calls set updated_at = now()
                  where opportunity_id = ${next.joined.lead}`;
        await tx`update whatsapp_threads set needs_reply = false, updated_by = ${workers.id}
                  where id = ${next.chat.thread}`;
        await tx`update opportunities set score = 7, score_changed_at = now() where id = ${next.kept.lead}`;
      }),
    );
    const [touched] = await asMigrator(
      (m) => m<{ all: boolean }[]>`
        select (select updated_at from files where id = ${next.deleted}) > now() - interval '1 hour'
           and (select updated_at from whatsapp_threads where id = ${next.chat.thread})
               > now() - interval '1 hour'
           and (select bool_and(updated_at > now() - interval '1 hour') from provider_calls
                 where opportunity_id = ${next.joined.lead}) as all`,
    );
    expect(touched?.all).toBe(true);
    expect(await windowOf(next.kept.lead)).toBe('stale');
    expect(await clean(next.kept.lead)).toEqual(byId(next.kept.lead, next.joined.lead));
    expect(await placesOf(allOf(next.kept, next.joined))).toEqual([]);
  });
});

describe('what goes with them, as in an erasure', () => {
  it('papers with their last four digits, uploads never filed, the consumer number and the sizing', async () => {
    const [kept, joined] = [await customer(), await customer()];
    const files = [
      await paper(kept.account, `Bill ${kept.name}.jpg`, true),
      await paper(kept.account, `Loose ${kept.name}.jpg`, false),
      await paper(joined.account, `Bill ${joined.name}.jpg`, true),
      await paper(joined.account, `Loose ${joined.name}.jpg`, false),
    ];
    const numbers = [kept, joined].map(() => `CN${testPhone()}`);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [i, c] of [kept, joined].entries()) {
          await tx`insert into lead_qualifications (opportunity_id, entity_id, monthly_bill_rupees,
                                                    discom_consumer_no, updated_by)
            values (${c.lead}, 1, 2400, ${numbers[i] ?? ''}, ${exec.id})`;
          await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                        in_bounds, reasons_json, engine_version, created_by)
            values (${newId()}, 1, ${c.lead}, 'rooftop', ${tx.json({ note: `${c.name} roof` })}, '{}'::jsonb,
                    true, '[]'::jsonb, 'retention', ${exec.id})`;
        }
      }),
    );
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    // The names go at once; the hourly sweep takes the bytes, and with them the last digits the
    // checks kept. Nothing else the checks found is lost.
    expect(await fileRows(...files)).toEqual([GONE_FILE, GONE_FILE, GONE_FILE, GONE_FILE]);
    await swept(...files);
    expect(await checksOf(...files)).toEqual([CHECKED, CHECKED, CHECKED, CHECKED]);
    expect((await fileRows(...files)).map((f) => f.pending)).toEqual([false, false, false, false]);
    for (const c of [kept, joined]) {
      expect(await rowsOf('documents', 'account_id', c.account)).toEqual([]);
      expect(await rowsOf('identity_documents', 'account_id', c.account)).toEqual([]);
      expect(await rowsOf('lead_qualifications', 'opportunity_id', c.lead)).toMatchObject([
        { row: { discom_consumer_no: null, monthly_bill_rupees: null } },
      ]);
      expect(await rowsOf('sizings', 'opportunity_id', c.lead)).toMatchObject([
        { row: { inputs_json: {} } },
      ]);
    }
    expect(await placesOf([...allOf(kept, joined), ...numbers])).toEqual([]);
  });

  it('the last digits of a paper somebody deleted before, whose bytes no sweep will take', async () => {
    const [mine, others] = [await customer(), await customer()];
    const [removed, untouched] = [
      await paper(mine.account, 'Aadhaar.jpg', false),
      await paper(others.account, 'Aadhaar.jpg', false),
    ];
    await asMigrator(
      (m) =>
        m`update files set deleted_at = now() where id = any (${[removed, untouched]}::uuid[])`,
    );
    await age(mine.account);
    expect(await clean(mine.lead)).toEqual([mine.lead]);
    expect(await checksOf(removed, untouched)).toEqual([
      CHECKED,
      { ...CHECKED, lastFour: LAST_FOUR },
    ]);
  });

  it('the last digits of a photo in a chat, whose bytes the media job removed before', async () => {
    const [mine, others] = [await customer(), await customer()];
    const [old, theirs] = [await chatOf(mine), await chatOf(others)];
    // A second photo in the same chat, still in its three years.
    const recent = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${recent}, 1, 'whatsapp_media', 'memory', ${`1/whatsapp_media/${recent}.jpg`},
                  ${`${recent}.jpg`}, 'image/jpeg', 10, ${'c'.repeat(64)}, 'ready', ${exec.id})`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                                                provider_message_id, file_id)
          values (${newId()}, 1, ${old.thread}, 'inbound', 'media', ${`wamid.recent.${recent}`}, ${recent})`;
      }),
    );
    const photos = [old.photo, recent, theirs.photo];
    for (const photo of photos) await checks(photo, { ...CHECKED, lastFour: LAST_FOUR });
    // The first photo of each chat is 40 months old, and the media job takes it.
    const messages = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        return tx<{ id: string }[]>`
          update whatsapp_messages set created_at = now() - interval '40 months'
           where file_id = any (${[old.photo, theirs.photo]}::uuid[]) returning id::text as id`;
      }),
    );
    const expired = await run<{ removed: unknown[] }>(workers, expireWhatsAppMedia, {
      entityId: 1,
      messageIds: messages.map((x) => x.id),
    });
    expect(expired.removed).toHaveLength(2);
    await age(mine.account);
    expect(await clean(mine.lead)).toEqual([mine.lead]);
    // Gone from the one whose bytes are gone; the other's leave with its bytes, at the sweep; and
    // the photo of a customer who stays is not touched.
    const kept = { ...CHECKED, lastFour: LAST_FOUR };
    expect(await checksOf(...photos)).toEqual([CHECKED, kept, kept]);
    expect(await fileRows(...photos)).toEqual([
      { ...GONE_FILE, pending: false },
      GONE_FILE,
      { name: `${others.name}.jpg`, deleted: true, pending: false },
    ]);
    await swept(recent);
    expect(await checksOf(...photos)).toEqual([CHECKED, CHECKED, kept]);
  });

  it('the same papers and files an erasure of the person takes, no more and no less', async () => {
    const left = async (c: Customer, files: string[]) => [
      await fileRows(...files),
      (await rowsOf('documents', 'account_id', c.account)).length,
      (await rowsOf('identity_documents', 'account_id', c.account)).length,
      await placesOf(allOf(c)),
    ];
    const papersOf = async (c: Customer): Promise<string[]> => {
      const removed = await paper(c.account, `Old ${c.name}.jpg`, false);
      await asMigrator((m) => m`update files set deleted_at = now() where id = ${removed}`);
      const filed = await paper(c.account, `Bill ${c.name}.jpg`, true);
      return [
        removed,
        filed,
        await paper(c.account, `Loose ${c.name}.jpg`, false),
        (await chatOf(c)).photo,
      ];
    };
    const [asks, idle] = [await customer(), await customer()];
    const [askedFiles, idleFiles] = [await papersOf(asks), await papersOf(idle)];
    await erase({ kind: 'lead', id: asks.lead });
    await age(idle.account);
    expect(await clean(idle.lead)).toEqual([idle.lead]);
    // An erasure leaves the last digits of the one deleted before to the next sweep, which the
    // clean-up takes itself: only the files' job may change what the checks found.
    await swept(...askedFiles.slice(0, 1));
    expect(await checksOf(...askedFiles.slice(0, 1))).toEqual(
      await checksOf(...idleFiles.slice(0, 1)),
    );
    const after = await left(idle, idleFiles);
    expect(after).toEqual(await left(asks, askedFiles));
    expect(after).toEqual([
      [{ ...GONE_FILE, pending: false }, GONE_FILE, GONE_FILE, GONE_FILE],
      0,
      0,
      [],
    ]);
  });

  it('the files the person sent on WhatsApp go too; with the rule turned round they would stay', async () => {
    const [kept, joined] = [await customer(), await customer()];
    const chats = [await chatOf(kept), await chatOf(joined)];
    const photos = chats.map((c) => c.photo);
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    // The other answer, in a transaction that is taken back: the chat is blanked, its files stay.
    const undone = new Error('taken back');
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`create or replace function app.retention_takes_chat_files() returns boolean
                     language sql immutable set search_path = '' as 'select false'`;
          await tx`select set_config('app.user_id', ${workers.id}, true),
                          set_config('app.entity_ids', '{1}', true),
                          set_config('app.permissions', 'crm.retention.run:entity', true)`;
          const [row] = await tx<{ result: CleanUp }[]>`
            select app.anonymise_stale_leads(1::smallint, ${MONTHS}, array[${kept.lead}]::uuid[],
                                             array[]::uuid[]) as result`;
          expect(row?.result).toMatchObject({ failed: 0, leads: [{}, {}] });
          expect(
            await tx`select name, deleted_at from files where id = any (${photos}::uuid[]) order by name`,
          ).toEqual(
            [`${kept.name}.jpg`, `${joined.name}.jpg`]
              .sort()
              .map((name) => ({ name, deleted_at: null })),
          );
          throw undone;
        }),
      ),
    ).rejects.toBe(undone);
    // The one chosen: they go with the customer.
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await fileRows(...photos)).toEqual([GONE_FILE, GONE_FILE]);
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
  });

  it('and the join can never be undone, at any step of a chain', async () => {
    const group = [await customer(), await customer(), await customer()] as const;
    const [top, middle, last] = group;
    const lower = await join(middle.account, last.account);
    const upper = await join(top.account, middle.account);
    const ids = group.map((c) => c.account);
    await age(...ids);
    await clean(top.lead);
    const after = await accounts(...ids);
    expect(after).toEqual([GONE, GONE, GONE]);
    expect(await reasonOf(undo(upper.id))).toBe('merge_undo_erased');
    expect(await reasonOf(undo(lower.id))).toBe('merge_undo_erased');
    expect(await accounts(...ids)).toEqual(after);
    expect(await placesOf(allOf(...group))).toEqual([]);
  });
});

describe('a join, an undo or a write that is running at the same time', () => {
  interface Session {
    release: () => Promise<void>;
  }

  /** A session that ran a statement and keeps what it holds until it is released. */
  async function holding(statement: string): Promise<Session> {
    let held: () => void = () => undefined;
    let open: () => void = () => undefined;
    const ready = new Promise<void>((done) => {
      held = done;
    });
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const session = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx.unsafe(statement);
        held();
        await gate;
      }),
    );
    await Promise.race([ready, session]);
    return {
      release: async () => {
        open();
        await session;
      },
    };
  }

  it.each(['customer', 'person', 'chat'] as const)(
    'a %s of the joined one held elsewhere: nobody goes, and the next night both do',
    async (what) => {
      const [kept, joined] = [await customer(), await customer()];
      const chat = await chatOf(joined);
      await join(kept.account, joined.account);
      await age(kept.account, joined.account);
      const before = await everyRow(kept, joined);
      const held = {
        customer: `select 1 from accounts where id = '${joined.account}' for update`,
        person: `select 1 from contacts where id = '${joined.person}' for update`,
        chat: `select 1 from whatsapp_threads where id = '${chat.thread}' for update`,
      };
      const session = await holding(held[what]);
      try {
        expect(await clean(kept.lead, joined.lead)).toEqual([]);
        expect(await everyRow(kept, joined)).toEqual(before);
      } finally {
        await session.release();
      }
      expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
      expect(await placesOf(allOf(kept, joined))).toEqual([]);
    },
  );

  /** A command that did its work and is not over until it is released, or taken back. */
  async function running(
    who: Principal,
    command: AnyCommand,
    input: unknown,
  ): Promise<{ end: (how: 'commit' | 'rollback') => Promise<void> }> {
    const undone = new Error('taken back');
    let held: () => void = () => undefined;
    let open: (how: 'commit' | 'rollback') => void = () => undefined;
    const ready = new Promise<void>((done) => {
      held = done;
    });
    const gate = new Promise<'commit' | 'rollback'>((done) => {
      open = done;
    });
    const session = asPrincipal(who, async (context) => {
      await runCommand(command, { context, audit, outbox }, input);
      held();
      if ((await gate) === 'rollback') throw undone;
    }).catch((e: unknown) => {
      if (e !== undone) throw e;
    });
    await Promise.race([ready, session]);
    return {
      end: async (how) => {
        open(how);
        await session;
      },
    };
  }

  /** What each does today for the joined customer, and the source the clean-up then finds. */
  const RUNNING: Record<
    string,
    {
      source: string;
      ready?: (c: Customer) => Promise<unknown>;
      start: (c: Customer, made: unknown) => ReturnType<typeof running>;
    }
  > = {
    'a paper being taken off': {
      source: 'documents',
      ready: (c) => paper(c.account, 'Bill.jpg', true),
      // The join moved the paper to the customer who stays, so it is found by its file.
      start: async (_c, file) => {
        const [document] = await asMigrator(
          (m) => m<{ id: string }[]>`select id from documents where file_id = ${String(file)}`,
        );
        return running(exec, unfileDocument, {
          entityId: 1,
          documentId: document?.id,
          reason: 'Another customer’s paper',
        });
      },
    },
    'a call to the menu being recorded': {
      source: 'provider_calls',
      start: (c) =>
        running(workers, recordInboundCall, {
          entityId: 1,
          series: 'ivr',
          callSid: `retention${newId().replaceAll('-', '')}`,
          from: c.phone,
        }),
    },
    'a call to the menu being recorded, on a number somebody else has too': {
      source: 'contact_phones',
      ready: (c) => customer({ phone: c.phone }),
      start: (c) =>
        running(workers, recordInboundCall, {
          entityId: 1,
          series: 'ivr',
          callSid: `retention${newId().replaceAll('-', '')}`,
          from: c.phone,
        }),
    },
    'a message being recorded, in a chat of their number that is nobody’s': {
      source: 'whatsapp_threads',
      ready: async (c) => {
        const { thread } = await chatOf(c);
        await asMigrator(
          (m) => m`update whatsapp_threads set account_id = null, contact_phone_id = null,
                                               opportunity_id = null where id = ${thread}`,
        );
        await customer({ phone: c.phone });
      },
      start: async (c) => {
        const { phoneNumberId } = await whatsappChannel(1);
        return running(workers, recordInboundWhatsApp, {
          phoneNumberId,
          waId: c.phone.slice(1),
          providerMessageId: `wamid.running.${newId()}`,
          kind: 'text',
          body: 'Is the pump in stock?',
          buttonPayload: null,
          sentAt: new Date().toISOString(),
          handledBy: 'assistant',
        });
      },
    },
  };

  it.each(Object.entries(RUNNING))(
    '%s: nobody goes that night; had it ended they are kept by it, taken back they go',
    async (_what, { source, ready, start }) => {
      for (const how of ['commit', 'rollback'] as const) {
        const [kept, joined, beside] = [await customer(), await customer(), await customer()];
        const made = await ready?.(joined);
        await join(kept.account, joined.account);
        await age(kept.account, joined.account, beside.account);
        const session = await start(joined, made);
        try {
          // The customer beside them, with nothing running, goes the same night.
          expect(await clean(kept.lead, joined.lead, beside.lead)).toEqual([beside.lead]);
        } finally {
          await session.end(how);
        }
        const [found] = await asMigrator(
          (m) => m<{ source: string | null }[]>`
            select app.retention_contact(${[kept.account, joined.account]}::uuid[], '{}',
                                         now() - make_interval(months => ${MONTHS})) as source`,
        );
        expect(found?.source ?? null).toBe(how === 'commit' ? source : null);
        expect(await clean(kept.lead)).toEqual(
          how === 'commit' ? [] : byId(kept.lead, joined.lead),
        );
      }
    },
  );

  /** What a command on a paper answers: the reason it was refused for, or that it went through. */
  const answerTo = (command: Promise<unknown>): Promise<string> =>
    command.then(
      () => 'accepted',
      (e: unknown) => (e as { details?: { reason?: string } }).details?.reason ?? String(e),
    );

  /** An upload's row by itself, as a job writes one: nothing before it looks at the customer. */
  const writeFile = (account: string) =>
    asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, account_id, created_by)
        values (${newId()}, 1, 'customer_document', 'memory', ${`1/customer_document/${newId()}`},
                'New bill.jpg', 'image/jpeg', 120, ${'b'.repeat(64)}, 'pending', ${account}, ${exec.id})`,
    ).catch((e: unknown) => {
      const reason = (e as { constraint_name?: string }).constraint_name;
      throw Object.assign(new Error('refused'), { details: { reason } });
    });

  it.each(['uploading', 'filing', 'writing'] as const)(
    '%s a paper while the clean-up holds the customer waits, and is refused; taken back, it is accepted',
    async (what) => {
      for (const end of ['commit', 'rollback'] as const) {
        const [kept, joined] = [await customer(), await customer()];
        await join(kept.account, joined.account);
        const waiting = await paper(kept.account, 'Bill.jpg', false);
        await checks(waiting, { ...CHECKED, lastFour: { aadhaar: [], bankAccount: [] } });
        await age(kept.account, joined.account);
        const undone = new Error('taken back');
        let answer: Promise<string> = Promise.resolve('');
        const night = asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`select set_config('app.user_id', ${workers.id}, true),
                            set_config('app.entity_ids', '{1}', true),
                            set_config('app.permissions', 'crm.retention.run:entity', true)`;
            const [row] = await tx<{ result: CleanUp }[]>`
              select app.anonymise_stale_leads(1::smallint, ${MONTHS}, array[${kept.lead}]::uuid[],
                                               array[]::uuid[]) as result`;
            expect(row?.result).toMatchObject({ failed: 0, leads: [{}, {}] });
            answer = answerTo(
              what === 'uploading'
                ? run(exec, beginUpload, {
                    entityId: 1,
                    purpose: 'customer_document',
                    bucket: 'memory',
                    name: 'New bill.jpg',
                    contentType: 'image/jpeg',
                    size: 120,
                    sha256: 'b'.repeat(64),
                    accountId: kept.account,
                  })
                : what === 'writing'
                  ? writeFile(kept.account)
                  : asPrincipal(exec, (context) =>
                      runCommand(
                        fileDocument,
                        { context, audit, outbox, hosted: false },
                        {
                          entityId: 1,
                          accountId: kept.account,
                          fileId: waiting,
                          kind: 'site_photo',
                          requirementKey: null,
                        },
                      ),
                    ),
            );
            // It waits for this transaction: nothing answers while the customer is held.
            const first = await Promise.race([
              answer,
              new Promise<string>((done) => setTimeout(done, 700, 'waits')),
            ]);
            expect(first).toBe('waits');
            if (end === 'rollback') throw undone;
          }),
        );
        if (end === 'commit') await night;
        else await expect(night).rejects.toBe(undone);
        expect(await answer).toBe(end === 'commit' ? 'customer_paper_anonymised' : 'accepted');
        const late = await asMigrator(
          (m) => m`select 1 from files where account_id = ${kept.account} and name = 'New bill.jpg'
                   union all select 1 from documents where account_id = ${kept.account}`,
        );
        expect(late).toHaveLength(end === 'commit' ? 0 : 1);
      }
    },
  );

  it('a call to the menu while the clean-up holds them waits; it names nobody after it, and taken back, them', async () => {
    for (const end of ['commit', 'rollback'] as const) {
      const [kept, joined] = [await customer(), await customer()];
      await join(kept.account, joined.account);
      await age(kept.account, joined.account);
      const undone = new Error('taken back');
      let call: Promise<InboundCallRecordDto> | undefined;
      const night = asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${workers.id}, true),
                          set_config('app.entity_ids', '{1}', true),
                          set_config('app.permissions', 'crm.retention.run:entity', true)`;
          const [row] = await tx<{ result: CleanUp }[]>`
            select app.anonymise_stale_leads(1::smallint, ${MONTHS}, array[${kept.lead}]::uuid[],
                                             array[]::uuid[]) as result`;
          expect(row?.result).toMatchObject({ failed: 0, leads: [{}, {}] });
          call = run<InboundCallRecordDto>(workers, recordInboundCall, {
            entityId: 1,
            series: 'ivr',
            callSid: `retention${newId().replaceAll('-', '')}`,
            from: joined.phone,
          });
          expect(
            await Promise.race([
              call.then(() => 'answered'),
              new Promise<string>((done) => setTimeout(done, 700, 'waits')),
            ]),
          ).toBe('waits');
          if (end === 'rollback') throw undone;
        }),
      );
      if (end === 'commit') await night;
      else await expect(night).rejects.toBe(undone);
      const recorded = await call;
      expect(recorded?.outcome).toBe('recorded');
      const [row] = await asMigrator(
        (m) => m<{ person: string | null }[]>`
          select (select p.contact_id::text from contact_phones p where p.id = pc.contact_phone_id) as person
            from provider_calls pc where pc.id = ${recorded?.providerCallId ?? ''}`,
      );
      expect(row?.person).toBe(end === 'commit' ? null : joined.person);
    }
  });

  it('and once they are gone no paper is uploaded or filed for either of them', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    const file = newId();
    for (const account of [kept.account, joined.account]) {
      expect(await answerTo(paper(account, 'Bill.jpg', false))).toBe('customer_paper_anonymised');
      await expect(
        asMigrator(
          (
            m,
          ) => m`insert into documents (id, entity_id, account_id, kind, file_id, sensitive, filed_by_kind,
                                          filed_by)
            values (${newId()}, 1, ${account}, 'other', ${file}, false, 'person', ${exec.id})`,
        ),
      ).rejects.toMatchObject({ constraint_name: 'customer_paper_anonymised' });
    }
  });

  it('a paper being uploaded for the joined one: nobody goes that night, nor the next', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    const session = await holding(
      `insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                          status, account_id, created_by)
       values ('${newId()}', 1, 'customer_document', 'memory', '1/customer_document/${newId()}.jpg',
               'Bill.jpg', 'image/jpeg', 10, '${'d'.repeat(64)}', 'pending', '${joined.account}', '${exec.id}')`,
    );
    try {
      expect(await clean(kept.lead)).toEqual([]);
    } finally {
      await session.release();
    }
    expect(await clean(kept.lead)).toEqual([]);
    await age(kept.account, joined.account);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
  });

  const GATE = 24_122_026;

  /**
   * The clean-up of one lead stopped just after it read the group and before it holds anybody,
   * while `meanwhile` runs and ends: the function that reads the group waits once, for this test.
   */
  async function between(
    lead: string,
    top: string,
    meanwhile: () => Promise<void>,
  ): Promise<string[]> {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx.unsafe(
          `alter function app.retention_customers(uuid) rename to retention_customers_read`,
        );
        await tx.unsafe(`
          create function app.retention_customers(p_account uuid) returns uuid[]
            language plpgsql stable set search_path = '' as $$
          declare
            v_ids uuid[] := app.retention_customers_read(p_account);
          begin
            if p_account = '${top}'::uuid
               and coalesce(pg_catalog.current_setting('test.group_read', true), '') = '' then
              perform pg_catalog.set_config('test.group_read', 'yes', true);
              perform pg_catalog.pg_advisory_xact_lock(${String(GATE)});
            end if;
            return v_ids;
          end $$`);
      }),
    );
    try {
      const session = await holding(`select pg_advisory_xact_lock(${String(GATE)})`);
      // With none to mark, the first question of the group is the loop's own.
      const job = cleanAndMark([lead], []);
      try {
        let waiting = false;
        for (let tries = 0; tries < 100 && !waiting; tries += 1) {
          const [seen] = await asMigrator(
            (m) => m<{ n: number }[]>`
              select count(*)::int as n from pg_locks
               where locktype = 'advisory' and objid = ${GATE} and not granted`,
          );
          waiting = (seen?.n ?? 0) > 0;
          if (!waiting) await new Promise((done) => setTimeout(done, 50));
        }
        expect(waiting).toBe(true);
        await meanwhile();
      } finally {
        await session.release();
      }
      return await job;
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx.unsafe(`drop function app.retention_customers(uuid)`);
          await tx.unsafe(
            `alter function app.retention_customers_read(uuid) rename to retention_customers`,
          );
        }),
      );
    }
  }

  it('a join that ends in between: the kept one waits for the next night, and both go then', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await age(kept.account, joined.account);
    const went = await between(kept.lead, kept.account, async () => {
      await join(kept.account, joined.account);
      await age(kept.account, joined.account);
    });
    expect(went).toEqual([]);
    expect((await accounts(kept.account, joined.account)).map((a) => a.name)).toEqual([
      kept.name,
      joined.name,
    ]);
    expect(await clean(kept.lead)).toEqual(byId(kept.lead, joined.lead));
    expect(await placesOf(allOf(kept, joined))).toEqual([]);
  });

  it('an undo that ends in between: the one it gave back, who has just written, is untouched', async () => {
    const [kept, joined] = [await customer(), await customer()];
    // Known by its customer alone: no lead of its own, so nothing but the group leads to it.
    await asMigrator((m) => m`delete from opportunities where id = ${joined.lead}`);
    const merge = await join(kept.account, joined.account);
    await age(kept.account, joined.account);
    let before: unknown[] = [];
    const went = await between(kept.lead, kept.account, async () => {
      await undo(merge.id);
      await age(kept.account, joined.account);
      await asMigrator(
        (m) => m`insert into activities (id, entity_id, account_id, type, body, actor_principal_id)
                 values (${newId()}, 1, ${joined.account}, 'note', 'Wrote to us today', ${exec.id})`,
      );
      before = await everyRow(joined);
    });
    expect(went).toEqual([]);
    expect(await everyRow(joined)).toEqual(before);
    // On its own the kept one is due, and goes alone.
    expect(await clean(kept.lead)).toEqual([kept.lead]);
    expect(await everyRow(joined)).toEqual(before);
    expect((await accounts(kept.account, joined.account)).map((a) => a.name)).toEqual([
      '',
      joined.name,
    ]);
  });
});

describe('who may reach it', () => {
  const asOwner = (permissions: string[], statement: string) => {
    const undone = new Error('taken back');
    return asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${workers.id}, true),
                        set_config('app.entity_ids', '{1}', true),
                        set_config('app.permissions', ${permissions.join(',')}, true)`;
        await tx.unsafe(statement);
        throw undone;
      }),
    ).then(
      () => 'ended',
      (e: unknown) => (e === undone ? 'allowed' : (e as { message: string }).message),
    );
  };
  const none = `'{}'::uuid[]`;

  it('no request role runs any part of it but the two definers of the job', async () => {
    const roles = await asMigrator(
      (m) => m<{ fn: string; role: string }[]>`
        select p.proname as fn, r.rolname as role
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          cross join pg_roles r
         where n.nspname = 'app'
           and p.proname in ('retention_customers', 'retention_papers', 'retention_takes_chat_files',
                             'lead_kept_reason', 'lead_idle', 'customer_idle', 'lead_is_stale',
                             'retention_kept_lapse_merge', 'retention_contact')
           and r.rolname in ('app_user', 'app_reader', 'readonly_reporter', 'auth_service',
                             'outbox_publisher', 'webhook_receiver', 'anon', 'authenticated')
           and has_function_privilege(r.oid, p.oid, 'EXECUTE')`,
    );
    expect(roles.filter((r) => r.fn !== 'retention_kept_lapse_merge')).toEqual([]);
    // A trigger's function answers nobody who calls it; the general grants test holds its rule.
    expect(roles.filter((r) => r.role === 'readonly_reporter')).toEqual([]);
  });

  it('and the clean-up’s permission erases no one on request', async () => {
    const c = await customer();
    const requestId = await inHand('erasure', { kind: 'lead', id: c.lead });
    expect(
      await asOwner(
        ['crm.retention.run:entity'],
        `select app.erase_privacy_subject(1::smallint, '${requestId}'::uuid)`,
      ),
    ).toBe('privacy.write is required');
    expect(
      await asOwner(
        ['crm.retention.run:entity'],
        `select app.erase_privacy_projects(1::smallint, ${Array(10).fill(none).join(', ')})`,
      ),
    ).toBe('privacy.write is required');
  });
});
