import { DomainError, hasGrant, type JobCostSummaryDto, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { checkPerson } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { readJobCostSummary } from '../finance/job-costs';

type HomeCtx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The period of the Executive home's margins (RP1b point 3): the orders confirmed this financial
 * year so far in India, from 1 April to today. A month is too short, since Tally's invoices follow
 * an order's confirmation and this month's jobs would mostly show no revenue yet; the financial
 * year is at most 366 days, as FN6's queries allow.
 */
export function marginsPeriod(now: Date): { from: string; to: string } {
  const today = istCalendarDate(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return { from: `${String(start)}-04-01`, to: today };
}

/**
 * The Executive home's margin on jobs for the request's one company (RP1b points 3 and 4): FN6's
 * `readJobCostSummary` by business line over `marginsPeriod()`, under the viewer's own grants.
 * Its groups are the margins by business line; its `total` the company's revenue, cost, margin,
 * budget, material and variance of its jobs with a full budget, and flags. FN6 refuses it without `finance.cost.read` and
 * `finance.read` for the company, so no agent, the workers principal or a voice session reads it.
 */
export async function homeMargins(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<JobCostSummaryDto> {
  checkPerson(ctx.principal, 'home.margins');
  const [entityId] = ctx.entityIds;
  if (entityId === undefined || ctx.entityIds.length !== 1) {
    throw new DomainError('validation_failed', 'the home reads one company at a time');
  }
  return readJobCostSummary(ctx, { entityId, ...marginsPeriod(now), by: 'segment' }, now);
}

/**
 * The group's margin on jobs by company (RP1b point 3): one `readJobCostSummary` for every company
 * of the request, which FN6 answers only to a viewer reading them at `all` scope; the group's
 * total is FN6's, never a sum of the companies made on the page.
 */
export async function homeMarginsGroup(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<JobCostSummaryDto> {
  checkPerson(ctx.principal, 'home.margins');
  return readJobCostSummary(ctx, { ...marginsPeriod(now), by: 'company' }, now);
}

/**
 * Whether a person sees the margins part in a company: both of FN6's grants for it. Without them
 * the part is simply absent (no tile, no refusal), as a General Manager's home is.
 */
export function readsMargins(
  principal: Pick<Principal, 'permissions'>,
  scope: 'entity' | 'all',
): boolean {
  return (
    hasGrant(principal.permissions, 'finance.cost.read', scope) &&
    hasGrant(principal.permissions, 'finance.read', scope)
  );
}
