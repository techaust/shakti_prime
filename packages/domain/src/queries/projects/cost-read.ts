import { COST_LINES_SHOWN, CostLineDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';

/**
 * The readers of a project's cost lines (J6, docs/03-roadmap-appendix/phase4.md §7.3, PRD PRJ-05).
 * Called only after the caller's `finance.cost.read` is checked, and row security narrows the rows
 * to that grant again; every line leaves only through the strict `CostLineDto`.
 */

type CostLineRow = typeof schema.projectCostLines.$inferSelect;

/** The lines as their DTOs, with each contractor's name and the reversal of each line. */
export async function toCostLineDtos(
  tx: RequestTx,
  rows: readonly CostLineRow[],
  reversedBy: ReadonlyMap<string, string>,
): Promise<CostLineDto[]> {
  const vendorIds = [...new Set(rows.flatMap((r) => (r.vendorId === null ? [] : [r.vendorId])))];
  // The contractor's name is read by the vendor master's own rule; a reader without it sees none.
  const vendors =
    vendorIds.length === 0
      ? []
      : await tx
          .select({ id: schema.vendors.id, name: schema.vendors.name })
          .from(schema.vendors)
          .where(inArray(schema.vendors.id, vendorIds));
  const names = new Map(vendors.map((v) => [v.id, v.name]));
  return rows.map((r) =>
    CostLineDto.parse({
      id: r.id,
      entityId: r.entityId,
      projectId: r.projectId,
      kind: r.kind,
      vendorId: r.vendorId,
      vendorName: r.vendorId === null ? null : (names.get(r.vendorId) ?? null),
      quantity: r.quantity,
      rate: r.rate,
      amount: r.amount,
      note: r.note,
      reversesId: r.reversesId,
      reversedById: reversedBy.get(r.id) ?? null,
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdBy,
    }),
  );
}

type ShownLine = CostLineRow & { reversedById: string | null };

/**
 * A project's newest lines, at most `COST_LINES_SHOWN` (`project_cost_lines_project_idx` read
 * backwards), each with the reversal that took it back, found among all the project's lines, not
 * only those shown (review M1).
 */
export async function readProjectCostLines(tx: RequestTx, projectId: string): Promise<ShownLine[]> {
  const l = schema.projectCostLines;
  return tx
    .select({
      ...getTableColumns(l),
      // qualified by hand: drizzle writes a bare column name inside a raw fragment
      reversedById: sql<
        string | null
      >`(select r.id::text from project_cost_lines r where r.reverses_id = project_cost_lines.id)`,
    })
    .from(l)
    .where(eq(l.projectId, projectId))
    .orderBy(desc(l.createdAt), desc(l.id))
    .limit(COST_LINES_SHOWN);
}

/**
 * Every line of a project added up and counted by the database under the same row policy, so the
 * total never depends on how many lines are shown.
 */
export async function projectCostTotals(
  tx: RequestTx,
  projectId: string,
): Promise<{ total: string; lineCount: number }> {
  const l = schema.projectCostLines;
  const [row] = await tx
    .select({
      total: sql<string>`coalesce(sum(${l.amount}), 0)::numeric(16, 2)::text`,
      lineCount: sql<number>`count(*)::int`,
    })
    .from(l)
    .where(eq(l.projectId, projectId));
  return { total: row?.total ?? '0.00', lineCount: row?.lineCount ?? 0 };
}
