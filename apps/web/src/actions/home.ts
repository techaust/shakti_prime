'use server';

import {
  DomainError,
  hasGrant,
  type PermissionKey,
  type Scope,
  type AgentsOverviewDto,
  type BriefingCardDto,
  type CashOverviewDto,
  type ManagerSlaDto,
  type SalesBySegmentOverviewDto,
  type Principal,
  type CallerHomeDto,
  type CreditHomeDto,
  type PipelineStagesDto,
  type ResponseTimeDto,
  type SalesOverviewDto,
  // RP1b
  type MarginsOverviewDto,
} from '@shakti/contracts';
import {
  agentsOverview,
  cashGroupTotal,
  executeQuery,
  homeAgents as homeAgentsQuery,
  homeCash as homeCashQuery,
  homeSalesBySegment as homeSalesBySegmentQuery,
  homeSlas as homeSlasQuery,
  salesBySegmentGroupTotal,
  homeCaller as homeCallerQuery,
  homeCredit as homeCreditQuery,
  homePipeline as homePipelineQuery,
  homeResponseTimes as homeResponseTimesQuery,
  homeSales as homeSalesQuery,
  readBriefingCard,
  salesGroupTotal,
  // RP1b
  homeMargins as homeMarginsQuery,
  homeMarginsGroup as homeMarginsGroupQuery,
  marginsPeriod,
  readsMargins,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import type { HomeSection } from '../screens/home';
import { requestMeta, sessionSectionEntities, signedIn, signedInIn } from './support';

/**
 * The reads of the home page's sections (docs/03-roadmap-appendix/phase1.md §9): thin wrappers over
 * the home queries, each run once in each company it is asked for. The query checks the grant its
 * section needs; a person who lacks it gets the failure message in that section's place.
 */

/**
 * Runs a section's read once in each company the session gives that section, as the person acts
 * in that company (their grants and team there, not the intersection of "All companies"), and puts
 * the answers together: every read answers one entry per company. The companies come from the
 * session, never from the caller's arguments, so no call opens more transactions than the person
 * holds companies. Each section's `run` names its own query for the slow-query log.
 */
async function inEach<T>(
  section: HomeSection,
  run: (principal: Principal, scope: { entityIds: number[]; requestId: string }) => Promise<T[]>,
  holds: (principal: Principal) => boolean = () => true,
): Promise<T[]> {
  const entityIds = await sessionSectionEntities(section);
  const { requestId } = await requestMeta();
  const parts = await Promise.all(
    entityIds.map(async (entityId) => {
      const principal = await signedInIn(entityId);
      return holds(principal) ? run(principal, { entityIds: [entityId], requestId }) : [];
    }),
  );
  return parts.flat();
}

/**
 * Whether the person holds what a block of RP1a's needs in a company: a block they cannot read
 * anywhere is left out of the page, as the General Manager's figures are, rather than shown as a
 * refusal (an Admin may have taken a grant off an Executive's role).
 */
const can =
  (...grants: readonly [PermissionKey, Scope][]) =>
  (principal: Principal) =>
    grants.some(([key, scope]) => hasGrant(principal.permissions, key, scope));

/** The companies of a section where the person holds a block's grant; none leaves it out. */
async function anyHolds(section: HomeSection, holds: (p: Principal) => boolean) {
  const entityIds = await sessionSectionEntities(section);
  const principals = await Promise.all(entityIds.map((id) => signedInIn(id)));
  return principals.some(holds);
}

/** The caller's queue summary and calls today, in the companies where the person is a caller. */
export async function homeCaller(): Promise<ActionResult<CallerHomeDto[]>> {
  return toResult('homeCaller', () =>
    inEach('caller', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeCallerQuery(context), {
        name: 'homeCaller',
      }),
    ),
  );
}

/**
 * The open leads by stage of each pipeline, for the General Manager's or the Executive's
 * companies. Anything but those two sections is refused.
 */
export async function homePipeline(section: unknown): Promise<ActionResult<PipelineStagesDto[]>> {
  return toResult('homePipeline', () => {
    if (section !== 'manager' && section !== 'executive') {
      throw new DomainError('validation_failed', 'invalid section');
    }
    return inEach(section, (principal, scope) =>
      executeQuery(principal, scope, (context) => homePipelineQuery(context), {
        name: 'homePipeline',
      }),
    );
  });
}

/** First calls past their limit, per company of the General Manager. */
export async function homeResponseTimes(): Promise<ActionResult<ResponseTimeDto[]>> {
  return toResult('homeResponseTimes', () =>
    inEach('manager', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeResponseTimesQuery(context), {
        name: 'homeResponseTimes',
      }),
    ),
  );
}

/** Quotes and orders this month, per company of the Executive, and the group's total. */
export async function homeSales(): Promise<ActionResult<SalesOverviewDto>> {
  return toResult('homeSales', async () => {
    const companies = await inEach('executive', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeSalesQuery(context), {
        name: 'homeSales',
      }),
    );
    return { companies, total: salesGroupTotal(companies) };
  });
}

/** Dealer credit, per company of Accounts. */
export async function homeCredit(): Promise<ActionResult<CreditHomeDto[]>> {
  return toResult('homeCredit', () =>
    inEach('accounts', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeCreditQuery(context), {
        name: 'homeCredit',
      }),
    ),
  );
}

// RP1a: the Executive's sales by segment, cash and agents; the General Manager's service figures
// (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01).

/** Orders confirmed this month by segment, per company of the Executive, and the group's total. */
export async function homeSalesBySegment(): Promise<
  ActionResult<SalesBySegmentOverviewDto | null>
> {
  return toResult('homeSalesBySegment', async () => {
    const holds = can(['crm.lead.read', 'entity']);
    if (!(await anyHolds('executive', holds))) return null;
    const companies = await inEach(
      'executive',
      (principal, scope) =>
        executeQuery(principal, scope, (context) => homeSalesBySegmentQuery(context), {
          name: 'homeSalesBySegment',
        }),
      holds,
    );
    return { companies, total: salesBySegmentGroupTotal(companies) };
  });
}

/** What is still to come in, per company of the Executive (the ageing view's totals). */
export async function homeCash(): Promise<ActionResult<CashOverviewDto | null>> {
  return toResult('homeCash', async () => {
    const holds = can(['finance.read', 'own']);
    if (!(await anyHolds('executive', holds))) return null;
    const companies = await inEach(
      'executive',
      (principal, scope) =>
        executeQuery(principal, scope, (context) => homeCashQuery(context), { name: 'homeCash' }),
      holds,
    );
    return { companies, total: cashGroupTotal(companies) };
  });
}

/** Each agent's runs and AI spend this month, per company of the Executive. */
export async function homeAgents(): Promise<ActionResult<AgentsOverviewDto | null>> {
  return toResult('homeAgents', async () => {
    const holds = can(['agents.autonomy.write', 'entity'], ['agents.killswitch', 'entity']);
    if (!(await anyHolds('executive', holds))) return null;
    const agents = await inEach(
      'executive',
      (principal, scope) =>
        executeQuery(principal, scope, (context) => homeAgentsQuery(context), {
          name: 'homeAgents',
        }),
      holds,
    );
    return agentsOverview(agents);
  });
}

/** The service figures, per company of the General Manager. */
export async function homeSlas(): Promise<ActionResult<ManagerSlaDto[]>> {
  return toResult('homeSlas', () =>
    inEach('manager', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeSlasQuery(context), { name: 'homeSlas' }),
    ),
  );
}

// AG3: the Chief of Staff's morning card (docs/runs/phase6/ag3-chief-of-staff.md point 10).

/**
 * The morning card, once for each company where the person is an Executive or a General Manager
 * (a person who is both sees it once), each read as the person acts in that company: today's
 * summary where their grants read it, and the checks their own grants run.
 */
export async function homeBriefing(): Promise<ActionResult<BriefingCardDto[]>> {
  return toResult('homeBriefing', async () => {
    const entityIds = [
      ...new Set([
        ...(await sessionSectionEntities('executive')),
        ...(await sessionSectionEntities('manager')),
      ]),
    ].sort((a, b) => a - b);
    const { requestId } = await requestMeta();
    const parts = await Promise.all(
      entityIds.map(async (entityId) => {
        const principal = await signedInIn(entityId);
        return executeQuery(
          principal,
          { entityIds: [entityId], requestId },
          (context) => readBriefingCard(context),
          { name: 'homeBriefing' },
        );
      }),
    );
    return parts.flat();
  });
}

// RP1b: the Executive's margin on jobs and project margins (docs/runs/phase6/rp1b-margins.md
// points 3 and 4).

/**
 * Margin on jobs this financial year, per company of the Executive where the person holds both of
 * FN6's grants (`finance.cost.read` and `finance.read`), read as they act in that company; and,
 * when the home shows more than one company and the person reads every one at `all` scope, the
 * group's figures by company from one read over them all, never a sum made here. Null when the
 * person holds the grants in no company, so the part is left out of the page.
 */
export async function homeMargins(): Promise<ActionResult<MarginsOverviewDto | null>> {
  return toResult('homeMargins', async () => {
    const holds = (principal: Principal) => readsMargins(principal, 'entity');
    if (!(await anyHolds('executive', holds))) return null;
    const now = new Date();
    const companies = await inEach(
      'executive',
      async (principal, scope) => [
        await executeQuery(principal, scope, (context) => homeMarginsQuery(context, now), {
          name: 'homeMargins',
        }),
      ],
      holds,
    );
    const entityIds = await sessionSectionEntities('executive');
    const viewer = await signedIn();
    const group =
      entityIds.length > 1 &&
      readsMargins(viewer, 'all') &&
      entityIds.every((id) => viewer.entityIds.includes(id))
        ? await executeQuery(
            viewer,
            { entityIds, requestId: (await requestMeta()).requestId },
            (context) => homeMarginsGroupQuery(context, now),
            { name: 'homeMarginsGroup' },
          )
        : null;
    return { ...marginsPeriod(now), companies, group };
  });
}
