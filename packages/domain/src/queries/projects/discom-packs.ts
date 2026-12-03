import {
  DISCOM_PACK_LIST_LIMIT,
  DiscomPackDto,
  DiscomPackListDto,
  DomainError,
  ListDiscomPacksInput,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, desc, eq, lte, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/*
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3): a project's packs as the caller
 * reads them, under the packs' row security (read with the project: projects.read for the
 * company, or `own` on the project, by a person who reads the customer), newest first, at most
 * the limit of each gate, on `discom_packs_project_gate_idx` (tests/spike/discom-packs-explain.ts).
 */

/**
 * The packs `where` names as the caller reads them, newest first, at most
 * `DISCOM_PACK_LIST_LIMIT` of each gate, so a gate prepared many times never pushes another
 * gate's packs out (the spike explains it).
 */
export function discomPacksQuery(tx: RequestTx, where: SQL | undefined) {
  const k = schema.discomPacks;
  const who = schema.principals;
  const ranked = tx
    .select({
      id: k.id,
      gateId: k.gateId,
      gate: k.gate,
      reason: k.reason,
      state: k.state,
      requestedAt: k.requestedAt,
      requestedById: k.requestedBy,
      readyAt: k.readyAt,
      fileId: k.fileId,
      rank: sql<number>`row_number() over (partition by ${k.gateId} order by ${k.requestedAt} desc, ${k.id} desc)`.as(
        'rank',
      ),
    })
    .from(k)
    .where(where)
    .as('ranked');
  return tx
    .select({
      id: ranked.id,
      gateId: ranked.gateId,
      gate: ranked.gate,
      reason: ranked.reason,
      state: ranked.state,
      requestedAt: ranked.requestedAt,
      requestedBy: who.displayName,
      readyAt: ranked.readyAt,
      fileId: ranked.fileId,
    })
    .from(ranked)
    .innerJoin(who, eq(who.id, ranked.requestedById))
    .where(lte(ranked.rank, DISCOM_PACK_LIST_LIMIT))
    .orderBy(desc(ranked.requestedAt), desc(ranked.id));
}

async function packRows(tx: RequestTx, where: SQL | undefined): Promise<DiscomPackDto[]> {
  const rows = await discomPacksQuery(tx, where);
  return rows.map((r) =>
    DiscomPackDto.parse({
      ...r,
      requestedAt: r.requestedAt.toISOString(),
      readyAt: r.readyAt?.toISOString() ?? null,
    }),
  );
}

/** One pack the caller reads, or undefined. */
export async function readDiscomPack(
  tx: RequestTx,
  entityId: number,
  packId: string,
): Promise<DiscomPackDto | undefined> {
  const k = schema.discomPacks;
  const [pack] = await packRows(tx, and(eq(k.id, packId), eq(k.entityId, entityId)));
  return pack;
}

type DiscomPackReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * `projects.subsidy.packs`: a project's packs, every gate's, newest first, at most the limit of
 * each gate: the Subsidy tab's one read, which it splits by gate (`useDiscomPacks()`). Empty for a project the
 * caller does not read, as its other rows are.
 */
export async function listDiscomPacks(
  ctx: DiscomPackReadContext,
  rawInput: unknown,
): Promise<DiscomPackListDto> {
  const input = parseQueryInput(ListDiscomPacksInput, rawInput, 'projects.subsidy.packs');
  checkPermission(ctx.principal, 'projects.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const k = schema.discomPacks;
  const packs = await packRows(
    ctx.tx,
    and(eq(k.projectId, input.projectId), eq(k.entityId, input.entityId)),
  );
  return DiscomPackListDto.parse({ packs });
}
