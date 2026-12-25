import {
  DomainError,
  MapTallyCompanyInput,
  newId,
  RegisterTallyConnectorInput,
  RetireTallyConnectorKeyInput,
  RotateTallyConnectorInput,
  TallyConnectorDto,
  TallyConnectorIdInput,
  TallyKeysAsRead,
  UnmapTallyCompanyInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { sealConnectorKey } from '../../tally/connector-key';
import { assertEntityInScope } from '../imports/shared';
import { assertTallyGroupScope } from './group-scope';

// TC2 Admin › Integrations › Tally (docs/03-roadmap-appendix/phase5.md §6.3): an Executive
// (`admin.integrations.write`, a person) registers a connector as a principal of its own, maps its
// Tally companies, rotates its key and revokes it, through the definers of the TC2 migration. The
// action makes each key (`newConnectorKey()`) and shows it once; the command seals it with the
// field cipher before it is stored, and no audit row, log or answer holds it. A connector serves
// the whole group, so every change but a mapping needs a request for every company (ADR 0016).

const c = schema.tallyConnectors;
const m = schema.tallyConnectorCompanies;
const cur = schema.tallyCursors;

const CONSTRAINT_REASONS = {
  tally_connector_companies_entity_unique: 'tally_company_already_mapped',
  tally_connector_companies_connector_id_tally_company_pk: 'tally_company_already_mapped',
  tally_connector_revoked: 'tally_connector_revoked',
  tally_connector_no_next_key: 'tally_connector_no_next_key',
} as const;

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** A connector as the Executive sees it, with the companies of the request mapped to it. */
export async function readTallyConnector(
  ctx: Pick<CommandContext, 'tx'>,
  connectorId: string,
): Promise<TallyConnectorDto> {
  const [row] = await ctx.tx
    .select({
      id: c.id,
      name: c.name,
      keyHint: c.keyHint,
      nextKeyHint: c.nextKeyHint,
      connectorVersion: c.connectorVersion,
      tallyVersion: c.tallyVersion,
      queueDepth: c.queueDepth,
      heldRows: c.heldRows,
      lastHeartbeatAt: c.lastHeartbeatAt,
      revokedAt: c.revokedAt,
      createdAt: c.createdAt,
    })
    .from(c)
    .where(eq(c.id, connectorId))
    .limit(1);
  if (!row) throw new DomainError('not_found', 'no such connector');
  const companies = await ctx.tx
    .select({
      tallyCompany: m.tallyCompany,
      entityId: m.entityId,
      reachable: m.reachable,
      lastAlterId: sql<number>`coalesce(${cur.lastAlterId}, 0)`.mapWith(Number),
      tallyLastAlterId: m.tallyLastAlterId,
      problem: m.problem,
      reportedAt: m.reportedAt,
    })
    .from(m)
    .leftJoin(cur, and(eq(cur.entityId, m.entityId), eq(cur.tallyCompany, m.tallyCompany)))
    .where(eq(m.connectorId, connectorId))
    .orderBy(asc(m.entityId), asc(m.tallyCompany));
  return TallyConnectorDto.parse({
    ...row,
    lastHeartbeatAt: iso(row.lastHeartbeatAt),
    revokedAt: iso(row.revokedAt),
    createdAt: row.createdAt.toISOString(),
    companies: companies.map((co) => ({ ...co, reportedAt: iso(co.reportedAt) })),
  });
}

/** The field cipher of the call; a runtime without one cannot keep a key. */
function cipherOf(ctx: CommandContext) {
  if (ctx.fieldCipher === undefined) {
    throw new DomainError('integration_unavailable', 'no field cipher on this runtime');
  }
  return ctx.fieldCipher;
}

/** `tally.connector.register`: a new connector and its first key, sealed. */
export const registerTallyConnector = defineCommand({
  name: 'tally.connector.register',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: RegisterTallyConnectorInput,
  output: TallyConnectorDto,
  auditFields: ['name', 'keyHint'],
  unmaskedFields: [
    // The connector's key, sealed whole; masking would break it.
    'key',
  ],
  // The key never reaches the audit row: only its last four characters.
  auditInput: (input) => ({ name: input.name, keyHint: input.key.slice(-4) }),
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertTallyGroupScope(ctx);
    const id = newId();
    // Sealed before any row is written: the key service is a network call.
    const sealed = await sealConnectorKey(cipherOf(ctx), id, input.key);
    const keyHint = input.key.slice(-4);
    await ctx.tx.execute(sql`
      select app.tally_connector_register(${id}::uuid, ${input.name}::text,
                                          ${JSON.stringify(sealed)}::jsonb, ${keyHint}::text)`);
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: id,
      entityId: null,
      after: { name: input.name, keyHint },
    });
    return readTallyConnector(ctx, id);
  },
});

/** `tally.connector.map`: a Tally company's vouchers belong to a company of the request. */
export const mapTallyCompany = defineCommand({
  name: 'tally.connector.map',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: MapTallyCompanyInput,
  output: TallyConnectorDto,
  auditFields: ['computer', 'tallyCompany'],
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    await ctx.tx.execute(sql`
      select app.tally_connector_map(${input.connectorId}::uuid, ${input.tallyCompany}::text,
                                     ${input.entityId}::smallint)`);
    const after = await readTallyConnector(ctx, input.connectorId);
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: input.entityId,
      after: { computer: after.name, tallyCompany: input.tallyCompany },
    });
    return after;
  },
});

/**
 * `tally.connector.unmap`: one Tally company stops being served by the connector; the group
 * company's other Tally companies (one per financial year, say) stay linked.
 */
export const unmapTallyCompany = defineCommand({
  name: 'tally.connector.unmap',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: UnmapTallyCompanyInput,
  output: TallyConnectorDto,
  auditFields: ['computer', 'tallyCompany'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const before = await readTallyConnector(ctx, input.connectorId);
    const mapped = before.companies.some(
      (co) => co.entityId === input.entityId && co.tallyCompany === input.tallyCompany,
    );
    if (!mapped) {
      throw new DomainError('not_found', 'the company is not mapped to the connector', {
        reason: 'tally_company_not_mapped',
      });
    }
    await ctx.tx.execute(sql`
      select app.tally_connector_unmap(${input.connectorId}::uuid, ${input.entityId}::smallint,
                                       ${input.tallyCompany}::text)`);
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: input.entityId,
      before: { computer: before.name, tallyCompany: input.tallyCompany },
      after: { computer: before.name, tallyCompany: null },
    });
    return readTallyConnector(ctx, input.connectorId);
  },
});

/**
 * Whoever makes, turns off or revokes a key of a connector takes turns with the others: the keys
 * are written by definers alone, so no row can be locked before they are read.
 */
async function holdConnectorKeys(ctx: CommandContext, connectorId: string): Promise<void> {
  const turn = `tally.connector.keys:${connectorId}`;
  await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${turn}, 0))`);
}

/**
 * `tally.connector.rotate`: a new key, sealed, valid beside the current one until that is retired.
 * It takes the place of a new key made earlier, so one that a colleague made since the page was
 * read (`seen`), and may be typing in at the office, is not thrown away unread.
 */
export const rotateTallyConnectorKey = defineCommand({
  name: 'tally.connector.rotate',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: RotateTallyConnectorInput,
  output: TallyConnectorDto,
  auditFields: ['computer', 'nextKeyHint'],
  unmaskedFields: [
    // The connector's key, sealed whole; masking would break it.
    'key',
  ],
  auditInput: (input) => ({ connectorId: input.connectorId, keyHint: input.key.slice(-4) }),
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertTallyGroupScope(ctx);
    const sealed = await sealConnectorKey(cipherOf(ctx), input.connectorId, input.key);
    await holdConnectorKeys(ctx, input.connectorId);
    const before = await readTallyConnector(ctx, input.connectorId);
    if (input.seen !== undefined) {
      // The connector's own heartbeats write its row, so nothing there says who made the key.
      await assertAsRead(ctx, { seen: input.seen, now: before, dto: TallyKeysAsRead, by: {} });
    }
    const keyHint = input.key.slice(-4);
    await ctx.tx.execute(sql`
      select app.tally_connector_rotate(${input.connectorId}::uuid,
                                        ${JSON.stringify(sealed)}::jsonb, ${keyHint}::text)`);
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: null,
      before: { computer: before.name, nextKeyHint: before.nextKeyHint },
      after: { computer: before.name, nextKeyHint: keyHint },
    });
    return readTallyConnector(ctx, input.connectorId);
  },
});

/**
 * `tally.connector.retire_key`: the new key becomes the only one; the old stops working. A key
 * turned off cannot be turned on again, so it is refused when the keys are no longer the two the
 * person was shown.
 */
export const retireTallyConnectorKey = defineCommand({
  name: 'tally.connector.retire_key',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: RetireTallyConnectorKeyInput,
  output: TallyConnectorDto,
  auditFields: ['computer', 'keyHint', 'nextKeyHint'],
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertTallyGroupScope(ctx);
    await holdConnectorKeys(ctx, input.connectorId);
    const before = await readTallyConnector(ctx, input.connectorId);
    await ctx.tx.execute(sql`select app.tally_connector_retire_key(${input.connectorId}::uuid)`);
    // The definer has locked the row, so the key it put in place is the one compared: a key made or
    // turned off since the first read shows here, and refusing takes the whole change back.
    const after = await readTallyConnector(ctx, input.connectorId);
    if (before.keyHint !== input.keyHint || after.keyHint !== input.nextKeyHint) {
      throw new DomainError('conflict', 'the connector has other keys than the ones shown', {
        reason: 'concurrent_change',
      });
    }
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: null,
      before: {
        computer: before.name,
        keyHint: before.keyHint,
        nextKeyHint: before.nextKeyHint,
      },
      after: { computer: before.name, keyHint: after.keyHint, nextKeyHint: null },
    });
    return after;
  },
});

/** `tally.connector.revoke`: the connector's keys stop working and its companies are freed. */
export const revokeTallyConnector = defineCommand({
  name: 'tally.connector.revoke',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: TallyConnectorIdInput,
  output: TallyConnectorDto,
  // Which computer, so the trail says it without its page.
  auditFields: ['computer', 'stoppedAt'],
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertTallyGroupScope(ctx);
    await holdConnectorKeys(ctx, input.connectorId);
    await ctx.tx.execute(sql`select app.tally_connector_revoke(${input.connectorId}::uuid)`);
    const after = await readTallyConnector(ctx, input.connectorId);
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: null,
      before: { computer: after.name, stoppedAt: null },
      after: { computer: after.name, stoppedAt: after.revokedAt },
    });
    return after;
  },
});
