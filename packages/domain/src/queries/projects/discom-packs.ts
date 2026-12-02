import {
  DISCOM_PACK_LIST_LIMIT,
  DiscomPackDto,
  DiscomPackListDto,
  DomainError,
  ListDiscomPacksInput,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, desc, eq, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/*
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3): a project's packs as the caller
 * reads them, under the packs' row security (read with the project: projects.read for the
 * company, or `own` on the project), newest first, on `discom_packs_project_gate_idx`
 * (tests/spike/discom-packs-explain.ts).
 */

/** The packs `where` names as the caller reads them, newest first (the spike explains it). */
export function discomPacksQuery(tx: RequestTx, where: SQL | undefined) {
  const k = schema.discomPacks;
  const who = schema.principals;
  return tx
    .select({
      id: k.id,
      gateId: k.gateId,
      gate: k.gate,
      reason: k.reason,
      state: k.state,
      requestedAt: k.requestedAt,
      requestedBy: who.displayName,
      readyAt: k.readyAt,
      fileId: k.fileId,
    })
    .from(k)
    .innerJoin(who, eq(who.id, k.requestedBy))
    .where(where)
    .orderBy(desc(k.requestedAt), desc(k.id))
    .limit(DISCOM_PACK_LIST_LIMIT);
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
 * `projects.subsidy.packs`: a project's packs, every gate's, newest first. Empty for a project the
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
