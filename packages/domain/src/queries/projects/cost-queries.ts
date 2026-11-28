import {
  ContractorsDto,
  ContractorsInput,
  DomainError,
  ProjectCostsDto,
  ProjectCostsInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { projectCostTotals, readProjectCostLines, toCostLineDtos } from './cost-read';

/**
 * The reads of the project page's Costs tab (J6, docs/03-roadmap-appendix/phase4.md §7.3, PRD
 * PRJ-05): refused without `finance.cost.read` for the company before anything is read, and
 * narrowed again by row security on `project_cost_lines`.
 */

type CostReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCostReader(ctx: CostReadContext, entityId: number): void {
  checkPermission(ctx.principal, 'finance.cost.read', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * A project's newest cost lines, reversals among them, how many it has in all, and the total of
 * every line as the database adds it up (review M1).
 */
export async function getProjectCosts(
  ctx: CostReadContext,
  rawInput: unknown,
): Promise<ProjectCostsDto> {
  const input = parseQueryInput(ProjectCostsInput, rawInput, 'projects.cost.list');
  requireCostReader(ctx, input.entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  const [rows, totals] = await Promise.all([
    readProjectCostLines(ctx.tx, project.id),
    projectCostTotals(ctx.tx, project.id),
  ]);
  const reversedBy = new Map(
    rows.flatMap((r) => (r.reversedById === null ? [] : [[r.id, r.reversedById] as const])),
  );
  const lines = await toCostLineDtos(ctx.tx, rows, reversedBy);
  const ids = [...new Set(lines.map((l) => l.createdBy))];
  const people =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({ id: schema.principals.id, name: schema.principals.displayName })
          .from(schema.principals)
          .where(inArray(schema.principals.id, ids))
          .orderBy(asc(schema.principals.displayName));
  return ProjectCostsDto.parse({ lines, people, ...totals });
}

/** The contractors a charge may name: the group's active vendors of kind contractor, by name. */
export async function listContractors(
  ctx: CostReadContext,
  rawInput: unknown,
): Promise<ContractorsDto> {
  const input = parseQueryInput(ContractorsInput, rawInput, 'projects.cost.contractors');
  requireCostReader(ctx, input.entityId);
  const v = schema.vendors;
  const contractors = await ctx.tx
    .select({ id: v.id, name: v.name })
    .from(v)
    .where(and(eq(v.kind, 'contractor'), eq(v.isActive, true)))
    .orderBy(asc(v.name), asc(v.id))
    .limit(500);
  return ContractorsDto.parse({ contractors });
}
