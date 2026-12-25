import {
  compareSemver,
  ConnectorHealth,
  SemverSchema,
  DomainError,
  HeldTallySnapshotDto,
  HeldTallyVoucherDto,
  HeldTallyVoucherPageDto,
  HeldTallyVouchersQuery,
  TallyCursorDto,
  type TallyConnectorDto,
  type TallyCursorQuery,
  type UnlinkedConnector,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { FieldEnvelopeSchema, type FieldEnvelope } from '../../privacy/field-cipher';
import { markOf } from '../../command/as-read';
import { readTallyConnector } from '../../commands/tally/connectors';
import { connectorHealth } from '../../tally/sync-rules';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

// TC2: the two reads a connector's routes make (docs/06-api.md §3.5), each through its definer as
// the connector's own principal, which reads no table.

type Ctx = Pick<RequestContext, 'tx' | 'entityIds'>;

/** A company served by a connector: the group's company and the name Tally gives it. */
export interface TallyConnectorCompany {
  entityId: number;
  entityCode: string;
  tallyCompany: string;
}

/** What the routes need to verify a connector's signature and scope its request. */
export interface TallyConnectorAuth {
  /** The current key sealed and, during a rotation, the next: opened with `openConnectorKeys()`. */
  sealedKeys: FieldEnvelope[];
  companies: TallyConnectorCompany[];
}

interface AuthRow {
  key_sealed: unknown;
  next_key_sealed: unknown;
  entity_id: number | null;
  entity_code: string | null;
  tally_company: string | null;
}

/**
 * The live connector the request's header names, asked as that connector before its signature is
 * checked; undefined for an unknown or revoked one. The definer answers only the caller's own row.
 */
export async function findTallyConnector(
  ctx: Ctx,
  connectorId: string,
): Promise<TallyConnectorAuth | undefined> {
  const rows = (await ctx.tx.execute(sql`
    select key_sealed, next_key_sealed, entity_id, entity_code, tally_company
      from app.tally_connector_auth(${connectorId}::uuid)`)) as unknown as AuthRow[];
  const [first] = rows;
  if (first === undefined) return undefined;
  const companies: TallyConnectorCompany[] = [];
  for (const row of rows) {
    if (row.entity_id === null || row.entity_code === null || row.tally_company === null) continue;
    companies.push({
      entityId: row.entity_id,
      entityCode: row.entity_code,
      tallyCompany: row.tally_company,
    });
  }
  return {
    sealedKeys: [
      FieldEnvelopeSchema.parse(first.key_sealed),
      ...(first.next_key_sealed === null ? [] : [FieldEnvelopeSchema.parse(first.next_key_sealed)]),
    ],
    companies,
  };
}

/** `GET /connector/tally/cursor`: the AlterID the BOS has accepted for a company, zero before any. */
export async function readTallyCursor(ctx: Ctx, query: TallyCursorQuery): Promise<TallyCursorDto> {
  if (!ctx.entityIds.includes(query.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope');
  }
  const [row] = (await ctx.tx.execute(sql`
    select last_alter_id, updated_at
      from app.tally_cursor(${query.entityId}::smallint, ${query.company}::text)`)) as unknown as {
    last_alter_id: string | number;
    updated_at: string | Date;
  }[];
  return TallyCursorDto.parse({
    company: query.company,
    lastAlterId: row === undefined ? 0 : Number(row.last_alter_id),
    updatedAt: row === undefined ? null : new Date(row.updated_at).toISOString(),
  });
}

/** A live connector's heartbeat and held rows, with when each alert last went out. */
export interface TallyConnectorAlertFacts {
  connectorId: string;
  lastHeartbeatAt: Date | undefined;
  silenceAlertedAt: Date | undefined;
  heldRows: number;
  heldSince: Date | undefined;
  heldAlertedAt: Date | undefined;
}

const dateOrUndefined = (value: string | Date | null): Date | undefined =>
  value === null ? undefined : new Date(value);

/**
 * The hourly jobs check's read (`system:workers`, `platform.jobs.check`): every live connector's
 * last heartbeat and held rows, through `app.tally_connector_alerts()`; nothing of any company.
 */
export async function readTallyConnectorAlerts(ctx: Ctx): Promise<TallyConnectorAlertFacts[]> {
  const rows = (await ctx.tx.execute(sql`
    select connector_id, last_heartbeat_at, silence_alerted_at, held_rows, held_since,
           held_alerted_at
      from app.tally_connector_alerts()`)) as unknown as {
    connector_id: string;
    last_heartbeat_at: string | Date | null;
    silence_alerted_at: string | Date | null;
    held_rows: number | null;
    held_since: string | Date | null;
    held_alerted_at: string | Date | null;
  }[];
  return rows.map((r) => ({
    connectorId: r.connector_id,
    lastHeartbeatAt: dateOrUndefined(r.last_heartbeat_at),
    silenceAlertedAt: dateOrUndefined(r.silence_alerted_at),
    heldRows: r.held_rows ?? 0,
    heldSince: dateOrUndefined(r.held_since),
    heldAlertedAt: dateOrUndefined(r.held_alerted_at),
  }));
}

/** Whether a stretch of held rows has had no alert yet. */
export function shouldAlertHeldRows(
  facts: Pick<TallyConnectorAlertFacts, 'heldSince' | 'heldAlertedAt'>,
): boolean {
  return (
    facts.heldSince !== undefined &&
    (facts.heldAlertedAt === undefined || facts.heldAlertedAt < facts.heldSince)
  );
}

/** True when the connector runs a version older than the latest release; false when either is unknown. */
function isOlder(running: string | null, latest: string | null): boolean {
  if (running === null || latest === null) return false;
  if (!SemverSchema.safeParse(running).success || !SemverSchema.safeParse(latest).success) {
    return false;
  }
  return compareSemver(running, latest) < 0;
}

/**
 * Integration health's Tally rows (`admin.integrations.write`), under the viewer's own policies:
 * each live connector's mapped companies of the request with the connector's last heartbeat,
 * version, outbox depth and held rows, the company's cursor and Tally's own last AlterID; and
 * (TC4) the latest release, whether the connector runs an older one, and its last update that
 * failed.
 */
export async function readTallyConnectorHealth(ctx: Ctx, now: Date): Promise<ConnectorHealth[]> {
  const rows = (await ctx.tx.execute(sql`
    select c.id as connector_id, c.name, c.connector_version, c.last_heartbeat_at, c.queue_depth,
           c.held_rows, m.entity_id, m.tally_company, m.reachable,
           m.unreachable_since, m.tally_last_alter_id,
           m.problem, cur.last_alter_id, cur.updated_at as last_batch_at,
           latest.version as latest_version, u.version as failed_version,
           u.problem as failed_problem, u.reported_at as failed_at
      from tally_connectors c
      join tally_connector_companies m on m.connector_id = c.id
      left join tally_cursors cur on cur.entity_id = m.entity_id
                                 and cur.tally_company = m.tally_company
      -- TC4: the latest release and the connector's last update that failed.
      left join tally_connector_update_reports u on u.connector_id = c.id
      left join lateral (
        select r.version from tally_connector_releases r
         order by string_to_array(r.version, '.')::int[] desc
         limit 1) latest on true
     where c.revoked_at is null
     order by c.name, m.entity_id, m.tally_company`)) as unknown as {
    connector_id: string;
    name: string;
    connector_version: string | null;
    last_heartbeat_at: string | Date | null;
    queue_depth: number | null;
    held_rows: number | null;
    entity_id: number;
    tally_company: string;
    reachable: boolean | null;
    unreachable_since: string | Date | null;
    tally_last_alter_id: string | number | null;
    problem: string | null;
    last_alter_id: string | number | null;
    last_batch_at: string | Date | null;
    latest_version: string | null;
    failed_version: string | null;
    failed_problem: string | null;
    failed_at: string | Date | null;
  }[];
  return rows.map((r) => {
    const heartbeat = dateOrUndefined(r.last_heartbeat_at);
    const health = connectorHealth(heartbeat, now);
    const cursor = Number(r.last_alter_id ?? 0);
    return ConnectorHealth.parse({
      connectorId: r.connector_id,
      name: r.name,
      entityId: r.entity_id,
      company: r.tally_company,
      connectorVersion: r.connector_version,
      latestVersion: r.latest_version,
      updateAvailable: isOlder(r.connector_version, r.latest_version),
      updateFailed:
        r.failed_version === null || r.failed_at === null
          ? null
          : {
              version: r.failed_version,
              problem: r.failed_problem,
              reportedAt: new Date(r.failed_at).toISOString(),
            },
      lastHeartbeatAt: heartbeat?.toISOString() ?? null,
      lastBatchAt: dateOrUndefined(r.last_batch_at)?.toISOString() ?? null,
      queueDepth: r.queue_depth ?? 0,
      heldRows: r.held_rows ?? 0,
      health,
      silent: health === 'silent',
      reachable: r.reachable,
      unreachableSince: dateOrUndefined(r.unreachable_since)?.toISOString() ?? null,
      lag:
        r.tally_last_alter_id === null ? null : Math.max(0, Number(r.tally_last_alter_id) - cursor),
      problem: r.problem,
    });
  });
}

/**
 * The live connectors linked to no company, which read nothing until they are, for Integration
 * health (`admin.integrations.write`). Only a request for every company can tell: a narrower one
 * reads the links of its own companies alone, so to it a connector of another company would look
 * unlinked, and it answers none.
 */
export async function readUnlinkedTallyConnectors(
  ctx: Ctx,
  now: Date,
): Promise<UnlinkedConnector[]> {
  const rows = (await ctx.tx.execute(sql`
    select c.id, c.name, c.last_heartbeat_at
      from tally_connectors c
     where c.revoked_at is null and (select app.request_covers_group())
       and not exists (select 1 from tally_connector_companies m where m.connector_id = c.id)
     order by c.name, c.id
     limit 50`)) as unknown as {
    id: string;
    name: string;
    last_heartbeat_at: string | Date | null;
  }[];
  return rows.map((r) => {
    const heartbeat = dateOrUndefined(r.last_heartbeat_at);
    return {
      connectorId: r.id,
      name: r.name,
      lastHeartbeatAt: heartbeat?.toISOString() ?? null,
      health: connectorHealth(heartbeat, now),
    };
  });
}

/**
 * Admin › Integrations › Tally (`admin.integrations.write`): every connector, live ones first, with
 * the companies of the request mapped to it, under the viewer's own policies.
 */
export async function listTallyConnectors(ctx: Ctx): Promise<TallyConnectorDto[]> {
  const ids = (await ctx.tx.execute(sql`
    select id from tally_connectors
     order by revoked_at is not null, created_at, id
     limit 50`)) as unknown as { id: string }[];
  const out: TallyConnectorDto[] = [];
  for (const { id } of ids) out.push(await readTallyConnector(ctx, id));
  return out;
}

/**
 * Tally checks (`finance.read` reads them; Accounts confirm with `finance.recon.write`): the
 * snapshots of the request's companies held over their limits, oldest first. Served by
 * `tally_snapshots_held_idx`.
 */
export async function listHeldTallySnapshots(ctx: Ctx): Promise<HeldTallySnapshotDto[]> {
  const rows = (await ctx.tx.execute(sql`
    select id, entity_id, tally_company, as_of, cardinality(held_guids) as would_remove, live,
           created_at
      from tally_snapshots
     where state = 'held' and entity_id = any (${`{${ctx.entityIds.join(',')}}`}::smallint[])
     order by created_at, id
     limit 100`)) as unknown as {
    id: string;
    entity_id: number;
    tally_company: string;
    as_of: string | Date;
    would_remove: number;
    live: number;
    created_at: string | Date;
  }[];
  return rows.map((r) =>
    HeldTallySnapshotDto.parse({
      snapshotId: r.id,
      entityId: r.entity_id,
      tallyCompany: r.tally_company,
      asOf: new Date(r.as_of).toISOString(),
      wouldRemove: r.would_remove,
      live: r.live,
      receivedAt: new Date(r.created_at).toISOString(),
    }),
  );
}

/** The position after a page's last record: its date and its GUID. */
const HeldCursorBody = z.object({ date: z.iso.date(), guid: z.string().min(1).max(100) }).strict();

/**
 * The records a held snapshot would mark removed that the viewer's policies let it read. `spared`
 * are those `app.tally_tombstone()` would leave now: gone already, or read from Tally again since
 * the check was taken.
 */
const heldVouchers = (snapshotId: string) => sql`
  with s as (
    select entity_id, tally_company, held_guids, as_of from tally_snapshots
     where id = ${snapshotId}::uuid and state = 'held'
  )
  select v.id, v.guid, v.type, v.voucher_no, v.voucher_date, v.party_name,
         v.state in ('tombstoned', 'reversed') or v.received_at > s.as_of as spared
    from s join tally_vouchers v
      on v.guid = any (s.held_guids) and v.entity_id = s.entity_id
     and v.tally_company = s.tally_company
  union all
  select v.id, v.guid, v.type, v.voucher_no, v.voucher_date, v.party_name,
         v.state in ('tombstoned', 'reversed') or v.received_at > s.as_of as spared
    from s join tally_purchase_vouchers v
      on v.guid = any (s.held_guids) and v.entity_id = s.entity_id
     and v.tally_company = s.tally_company`;

/**
 * How many receipts and credit notes a held snapshot would mark removed that pay an order now, each
 * counted once however many milestones it paid. The records `app.tally_tombstone()` marks on a
 * confirmation (still live, stored before the check was taken), and of their payments those no row
 * has undone, which the platform then undoes. Served by the GUID and `payments_voucher_idx`
 * indexes, under the viewer's own policies (`finance.read` over each order).
 */
const heldPaymentsQuery = (snapshotId: string) => sql`
  select count(distinct p.tally_voucher_id)::int as payments
    from tally_snapshots s
    join tally_vouchers v
      on v.guid = any (s.held_guids) and v.entity_id = s.entity_id
     and v.tally_company = s.tally_company
     and v.state not in ('tombstoned', 'reversed') and v.received_at <= s.as_of
    join payments p on p.tally_voucher_id = v.id and p.reverses_id is null
   where s.id = ${snapshotId}::uuid and s.state = 'held'
     and not exists (select 1 from payments u where u.reverses_id = p.id)`;

/** What confirming a held check would do now, as the person confirming it is told. */
export interface HeldEffect {
  /** The records it would mark removed; a purchase this viewer cannot read still counts. */
  recordsMarked: number;
  /** The receipts and credit notes among them that pay an order. */
  paymentsUndone: number;
  /** Which records and which orders those are: `heldMark()`. */
  mark: string;
}

/** A record a check marks removed, with the order it is matched to. */
interface MarkedRecord {
  guid: string;
  order: string | null;
}

/**
 * The records a check marks removed and the order each is matched to, in one word. It covers every
 * record of the check the reader sees, not only those a page of it lists: a match that moves among
 * the others changes the word too. A purchase the reader cannot see is only in the count.
 */
const heldMark = (records: readonly MarkedRecord[]): string =>
  markOf(records.map(({ guid, order }) => `${guid} ${order ?? '-'}`).sort());

/** The order a voucher is matched to now, over the alias given; at most one row. */
const liveMatch = (voucherId: SQL): SQL => sql`
  select l.sales_order_id from reconciliation_links l
   where l.tally_voucher_id = ${voucherId} and l.reverses_id is null
     and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id)
   limit 1`;

/**
 * `HeldEffect` of a held snapshot, with how many of its records this viewer can see; undefined when
 * it is not held in one of the request's companies. The page and the command that confirms it both
 * ask here, so what the question says and what the command compares are one count.
 */
export async function readHeldEffect(
  ctx: Pick<Ctx, 'tx' | 'entityIds'>,
  snapshotId: string,
): Promise<(HeldEffect & { total: number }) | undefined> {
  const [snapshot] = (await ctx.tx.execute(sql`
    select cardinality(held_guids) as held from tally_snapshots
     where id = ${snapshotId}::uuid and state = 'held'
       and entity_id = any (${`{${ctx.entityIds.join(',')}}`}::smallint[])`)) as unknown as {
    held: number;
  }[];
  if (snapshot === undefined) return undefined;
  const held = (await ctx.tx.execute(sql`
    select held.guid, held.spared, matched.sales_order_id as "order"
      from (${heldVouchers(snapshotId)}) held
      left join lateral (${liveMatch(sql`held.id`)}) matched on not held.spared`)) as unknown as (MarkedRecord & {
    spared: boolean;
  })[];
  const marked = held.filter((v) => !v.spared);
  const [undone] = (await ctx.tx.execute(heldPaymentsQuery(snapshotId))) as unknown as {
    payments: number;
  }[];
  return {
    total: held.length,
    recordsMarked: snapshot.held - (held.length - marked.length),
    paymentsUndone: undone?.payments ?? 0,
    mark: heldMark(marked),
  };
}

/**
 * What a confirmation has just marked removed, before the platform undoes it: how many receipts and
 * credit notes among it pay an order, and `heldMark()` of it. The records are locked by then, so no
 * match can be made or undone beside it.
 */
export async function readMarkedNow(
  ctx: Pick<Ctx, 'tx'>,
  snapshotId: string,
): Promise<Pick<HeldEffect, 'paymentsUndone' | 'mark'>> {
  const records = (await ctx.tx.execute(sql`
    with s as (
      select id, entity_id, tally_company from tally_snapshots where id = ${snapshotId}::uuid),
    v as (
      select v.id, v.guid, v.entity_id, v.tally_company from tally_vouchers v
      union all
      select p.id, p.guid, p.entity_id, p.tally_company from tally_purchase_vouchers p)
    select v.guid, matched.sales_order_id as "order"
      from s
      join tally_voucher_tombstones b on b.snapshot_id = s.id
      join v on v.guid = b.voucher_guid and v.entity_id = s.entity_id
            and v.tally_company = s.tally_company
      left join lateral (${liveMatch(sql`v.id`)}) matched on true`)) as unknown as MarkedRecord[];
  const [marked] = (await ctx.tx.execute(sql`
    select count(distinct p.tally_voucher_id)::int as payments
      from tally_voucher_tombstones b
      join tally_vouchers v on v.guid = b.voucher_guid and v.entity_id = b.entity_id
      join payments p on p.tally_voucher_id = v.id and p.reverses_id is null
     where b.snapshot_id = ${snapshotId}::uuid
       and not exists (select 1 from payments u where u.reverses_id = p.id)`)) as unknown as {
    payments: number;
  }[];
  return { paymentsUndone: marked?.payments ?? 0, mark: heldMark(records) };
}

/**
 * Tally checks: one page of the records a held snapshot of the request's companies would mark
 * removed, newest first, with their number, date, party and type, the order marking each changes
 * (looked up for the page's records alone) and never an amount, under the
 * viewer's own policies: `finance.read` for sales, receipts and credit notes, and
 * `procurement.rate.read` as well for purchases and debit notes, so `total` counts what this
 * viewer can see; with what a confirmation does now, how many records it marks (every record it was
 * held for but those it would leave, of which a purchase this viewer cannot read still counts) and
 * how many payments it undoes. A snapshot no longer held
 * (confirmed, or replaced by a newer one) answers `tally_snapshot_missing`. Served by each voucher
 * table's GUID index.
 */
export async function listHeldTallyVouchers(
  ctx: Ctx,
  raw: unknown,
): Promise<HeldTallyVoucherPageDto> {
  const input = parseQueryInput(HeldTallyVouchersQuery, raw, 'listHeldTallyVouchers');
  const after = input.cursor === undefined ? undefined : decodeCursor(HeldCursorBody, input.cursor);
  const effect = await readHeldEffect(ctx, input.snapshotId);
  if (effect === undefined) {
    throw new DomainError('not_found', 'no such held snapshot', {
      reason: 'tally_snapshot_missing',
    });
  }
  const rows = (await ctx.tx.execute(sql`
    with page as (
      select * from (${heldVouchers(input.snapshotId)}) held
       where ${after?.date ?? null}::date is null
          or (voucher_date, guid) < (${after?.date ?? null}::date, ${after?.guid ?? null}::text)
       order by held.voucher_date desc, held.guid desc
       limit ${input.limit + 1})
    select page.guid, page.type, page.voucher_no, page.voucher_date::text as voucher_date,
           page.party_name, matched.sales_order_id as order_id, so.so_no
      from page
      left join lateral (${liveMatch(sql`page.id`)}) matched on not page.spared
      left join sales_orders so on so.id = matched.sales_order_id
     order by page.voucher_date desc, page.guid desc`)) as unknown as {
    guid: string;
    type: string;
    voucher_no: string;
    voucher_date: string;
    party_name: string | null;
    order_id: string | null;
    so_no: string | null;
  }[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return HeldTallyVoucherPageDto.parse({
    ...effect,
    items: page.map((r) =>
      HeldTallyVoucherDto.parse({
        guid: r.guid,
        type: r.type,
        voucherNo: r.voucher_no,
        voucherDate: r.voucher_date,
        partyName: r.party_name,
        order: r.order_id === null ? null : { id: r.order_id, soNo: r.so_no },
      }),
    ),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ date: last.voucher_date, guid: last.guid })
        : null,
  });
}
