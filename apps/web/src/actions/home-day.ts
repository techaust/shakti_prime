'use server';

import {
  DomainError,
  HomeListInput,
  type ConvertingBoardDto,
  type HomeFirstStepsDto,
  type HomeLaneDto,
  type HomeOrdersByDayDto,
  type HomePastDueDto,
  type HomePeopleDto,
  type HomeWaitingDto,
  type HomeWaitingRowDto,
  type HomeWeekDto,
  type TeamQueueDto,
} from '@shakti/contracts';
import {
  executeQuery,
  HOME_WAITING_READS,
  homeCallbacks,
  homeDispatches,
  homeFirstSteps as homeFirstStepsQuery,
  homeOrdersByDay,
  homeOwnVisits,
  homePastDue,
  homePeople,
  homeQuotesToday,
  homeTeamCallbacks,
  homeVisits,
  homeWeek,
  listTeamQueues,
  loadConvertingBoard,
  requestCoversAllCompanies,
} from '@shakti/domain';
import { DAY_SECTIONS, type DaySection } from '../screens/home';
import { KINDS_OF_SECTION, LINE_ONLY_KINDS, type WaitingPart } from '../screens/home-waiting';
import { eachWhereAllowed, inEach, whereAllowed } from './home-support';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn, signedInIn, testNow } from './support';

/**
 * The reads of Home's day (docs/runs/phase7/vs-home.md): thin wrappers over the queries of
 * `queries/home`, each once in each company the session gives the role, as the person acts there,
 * and in one transaction a company. A read the person's rights there do not cover is left out.
 */

/** What a company's read of the person's sections runs, section by section. */
const inEachDay = async <T>(
  run: (section: DaySection) => Parameters<typeof inEach<T>>[1],
): Promise<T[]> => (await Promise.all(DAY_SECTIONS.map((s) => inEach(s, run(s))))).flat();

/** Everything that waits for the person: each kind their role in a company names. */
export async function homeWaiting(): Promise<ActionResult<WaitingPart[]>> {
  return toResult('homeWaiting', async () => {
    const now = (await testNow()) ?? new Date();
    return inEachDay<WaitingPart>(
      (section) => (principal, scope) =>
        executeQuery(
          principal,
          scope,
          async (context) => {
            const parts: WaitingPart[] = [];
            for (const kind of [
              ...KINDS_OF_SECTION[section],
              ...(LINE_ONLY_KINDS[section] ?? []),
            ]) {
              const part = await whereAllowed(() => HOME_WAITING_READS[kind](context, {}, now));
              if (part !== undefined) parts.push(part);
            }
            return parts;
          },
          { name: 'homeWaiting' },
        ),
    );
  });
}

/** One page of one kind's list in one company: the same read, and so the same count, as its line. */
export async function homeWaitingList(rawInput: unknown): Promise<ActionResult<HomeWaitingDto>> {
  return toResult('homeWaitingList', async () => {
    const { kind, entityId, cursor, personId } = parseInput(HomeListInput, rawInput);
    const now = (await testNow()) ?? new Date();
    const principal = await signedInIn(entityId);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [entityId], requestId },
      (context) =>
        HOME_WAITING_READS[kind](
          context,
          {
            limit: 50,
            ...(cursor === undefined ? {} : { cursor }),
            ...(personId === undefined ? {} : { personId }),
          },
          now,
        ),
      { name: 'homeWaitingList' },
    );
  });
}

/** The sections whose day has the goods that left and those to leave. */
const GOODS_SECTIONS: readonly DaySection[] = ['manager', 'executive', 'store', 'inventory'];

/** The lanes of the person's day, and what comes next for a caller. */
export interface HomeDayLanes {
  lanes: HomeLaneDto[];
  /** The next callback still to come, a company each. */
  next: (HomeWaitingRowDto & { entityId: number })[];
  /** Callers of a team with callbacks today that the line has no room for. */
  moreCallers: number;
}

export async function homeDayLanes(): Promise<ActionResult<HomeDayLanes>> {
  return toResult('homeDayLanes', async () => {
    const now = (await testNow()) ?? new Date();
    const parts = await inEachDay<HomeDayLanes>(
      (section) => (principal, scope) =>
        executeQuery(
          principal,
          scope,
          async (context) => {
            const day: HomeDayLanes = { lanes: [], next: [], moreCallers: 0 };
            if (section === 'caller' || section === 'converter' || section === 'store') {
              const own = await whereAllowed(() => homeCallbacks(context, now));
              if (own !== undefined) day.lanes.push(own.lane);
              if (own !== undefined && own.next !== null) {
                day.next.push({ ...own.next, entityId: own.entityId });
              }
            }
            if (section === 'converter') {
              const quotes = await whereAllowed(() => homeQuotesToday(context, {}, now));
              if (quotes !== undefined) day.lanes.push(quotes.lane);
            }
            if (section === 'lead') {
              const team = await whereAllowed(() => homeTeamCallbacks(context, now));
              if (team !== undefined) day.lanes.push(...team.lanes);
              day.moreCallers = team?.moreLanes ?? 0;
            }
            if (section === 'manager' || section === 'executive') {
              const visits = await whereAllowed(() => homeVisits(context, now));
              if (visits !== undefined) day.lanes.push(visits.lane);
            }
            if (section === 'field') {
              const own = await whereAllowed(() => homeOwnVisits(context, now));
              if (own !== undefined) day.lanes.push(own.lane);
            }
            if (GOODS_SECTIONS.includes(section)) {
              const goods = await whereAllowed(() => homeDispatches(context, now));
              if (goods !== undefined) day.lanes.push(goods.left, goods.toLeave);
            }
            return [day];
          },
          { name: 'homeDayLanes' },
        ),
    );
    return {
      lanes: parts.flatMap((p) => p.lanes),
      next: parts.flatMap((p) => p.next),
      moreCallers: parts.reduce((n, p) => n + p.moreCallers, 0),
    };
  });
}

/** This week beside last, per company of the General Manager. */
export async function homeWeeks(): Promise<ActionResult<HomeWeekDto[]>> {
  return toResult('homeWeeks', () =>
    eachWhereAllowed('manager', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homeWeek(context, now), { name: 'homeWeeks' }),
    ),
  );
}

/** Who is at work today, per company of the General Manager. */
export async function homePeopleToday(): Promise<ActionResult<HomePeopleDto[]>> {
  return toResult('homePeopleToday', () =>
    eachWhereAllowed('manager', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homePeople(context, {}, now), {
        name: 'homePeopleToday',
      }),
    ),
  );
}

/** Orders confirmed by day, this month and last, per company of the Executive. */
export async function homeOrdersMonth(): Promise<ActionResult<HomeOrdersByDayDto[]>> {
  return toResult('homeOrdersMonth', () =>
    eachWhereAllowed('executive', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homeOrdersByDay(context, now), {
        name: 'homeOrdersMonth',
      }),
    ),
  );
}

/** Money past its date, per company of the Executive or of Accounts; any other role is refused. */
export async function homePastDues(section: unknown): Promise<ActionResult<HomePastDueDto[]>> {
  return toResult('homePastDues', () => {
    if (section !== 'executive' && section !== 'accounts') {
      throw new DomainError('validation_failed', 'invalid section');
    }
    return eachWhereAllowed(section, (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homePastDue(context, {}, now), {
        name: 'homePastDues',
      }),
    );
  });
}

/** The projects past their days, per company of the Executive. */
export async function homeProjectsLate(): Promise<ActionResult<HomeWaitingDto[]>> {
  return toResult('homeProjectsLate', () =>
    eachWhereAllowed('executive', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        (context) => HOME_WAITING_READS.projects_late(context, {}, now),
        { name: 'homeProjectsLate' },
      ),
    ),
  );
}

/** The queue of every caller of the lead's teams, as Calling shows them. */
export async function homeTeamQueues(): Promise<ActionResult<TeamQueueDto[]>> {
  return toResult('homeTeamQueues', async () =>
    (
      await eachWhereAllowed('lead', (principal, scope, now) =>
        executeQuery(principal, scope, (context) => listTeamQueues(context, {}, now), {
          name: 'homeTeamQueues',
        }),
      )
    ).flat(),
  );
}

/** What Converting asks of the converter next, in Converting's own order. */
export async function homeSteps(): Promise<ActionResult<ConvertingBoardDto[]>> {
  return toResult('homeSteps', () =>
    eachWhereAllowed('converter', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => loadConvertingBoard(context, {}, now), {
        name: 'homeSteps',
      }),
    ),
  );
}

/** What the companies in view still lack, for the person's own work in each. */
export interface HomeFirstStepsRead {
  parts: HomeFirstStepsDto[];
  /** Whether every active company is in view, as a change to what they share needs. */
  coversGroup: boolean;
}

/**
 * What comes first while a company is not ready, once in each company in view as the person acts
 * there. For every role, so it goes by the companies viewed and not by a section of Home.
 */
export async function homeFirstSteps(): Promise<ActionResult<HomeFirstStepsRead>> {
  return toResult('homeFirstSteps', async () => {
    const now = (await testNow()) ?? new Date();
    const viewer = await signedIn();
    const { requestId } = await requestMeta();
    const parts = await Promise.all(
      viewer.entityIds.map(async (entityId) =>
        executeQuery(
          await signedInIn(entityId),
          { entityIds: [entityId], requestId },
          (context) => homeFirstStepsQuery(context, now),
          { name: 'homeFirstSteps' },
        ),
      ),
    );
    // Asked only while something is left to say: on most days nothing is.
    const coversGroup =
      parts.every((p) => p.steps.length === 0) ||
      (await executeQuery(viewer, { requestId }, (context) => requestCoversAllCompanies(context), {
        name: 'homeFirstStepsScope',
      }));
    return { parts, coversGroup };
  });
}
