import { HomeJobDto, HomeJobInput } from '@shakti/contracts';
import { checkPermission } from '../../command/run-command';
import {
  jobDispatchesSql,
  materialIssueOf,
  type JobDispatchRow,
} from '../inventory/job-dispatches';
import { parseQueryInput } from '../parse-input';
import { getProjectQc } from '../projects/qc-queries';
import { oneCompany, type HomeCtx } from './waiting';

// The Field Engineer's part of the homes of the work (docs/runs/phase7/vs-home-work.md, point 16):
// what the job of the hour needs. The visits are `homeOwnVisits()`, the month and the claims the
// person's own pages' reads.

/**
 * A job of the person's own: the goods that have left the hub for it, without any value
 * (`app.job_dispatches()` answers for the caller's own jobs alone), and the checklist of the step it
 * stands at. A project the caller does not read is not found.
 */
export async function homeJob(ctx: HomeCtx, rawInput: unknown): Promise<HomeJobDto> {
  const { projectId } = parseQueryInput(HomeJobInput, rawInput, 'home.job');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'projects.read', 'own');
  checkPermission(ctx.principal, 'inventory.stock.read', 'own');
  const { steps } = await getProjectQc(ctx, { entityId, projectId });
  const goods = (await ctx.tx.execute(
    jobDispatchesSql([projectId]),
  )) as unknown as JobDispatchRow[];
  const step = steps.find((s) => s.state === 'open' && s.checklist !== null);
  return HomeJobDto.parse({
    entityId,
    projectId,
    goods: goods
      .map(materialIssueOf)
      .map(({ dispatchNo, state, departedAt, deliveredAt }) => ({
        dispatchNo,
        state,
        departedAt,
        deliveredAt,
      }))
      .sort((a, b) => b.dispatchNo - a.dispatchNo),
    check:
      step === undefined
        ? null
        : {
            step: { key: step.key, title: step.title },
            points: step.checklist?.items.length ?? 0,
            sent: step.inspections[0]?.state ?? null,
          },
  });
}
