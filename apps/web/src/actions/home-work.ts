'use server';

import type {
  CountWorkRowDto,
  DispatchWorkRowDto,
  HomeGoodsInDto,
  HomeJobDto,
  HomeLeaveAskedDto,
  HomeMoneyWorkDto,
  HomeOwnVisitsDto,
  HomePeopleDto,
  HomePersonRoleDto,
  HomeScheduleDto,
  HomeWaitingDto,
  HomeWhoToAskDto,
  InventoryHomeDto,
  MyAttendanceMonthDto,
  ProjectLaneDto,
  RunningLowPageDto,
  TallyWorkCountsDto,
} from '@shakti/contracts';
import {
  executeQuery,
  getMyExpenses,
  homeDealersOverLimit,
  homeGoodsIn as homeGoodsInQuery,
  homeHadStock,
  homeJob,
  homeLeaveAsked,
  homeMoneyWork,
  homeOwnVisits,
  homePeople,
  homeRolesOf,
  homeSchedule,
  homeWhoToAsk as homeWhoToAskQuery,
  listCountWork,
  listDispatchWork,
  listIncentiveMonths,
  listRunningLow,
  listSalarySheets,
  readCountTabs,
  readInventoryHome,
  readMyAttendanceMonth,
  readProjectBoard,
  readTallyLastRead,
  readTallyWorkCounts,
} from '@shakti/domain';
import { previousMonth } from '../screens/stock-valuation';
import { istDay } from '../screens/ist';
import { comingVisit, currentVisit, isOver } from '../screens/home-work';
import { eachWhereAllowed, whereAllowed } from './home-support';
import { toResult, type ActionResult } from './result';

/**
 * The reads of the homes of the work (docs/runs/phase7/vs-home-work.md): thin wrappers over the
 * queries of `queries/home` and over the lists each part opens, each once in each company the
 * session gives the role, as the person acts there. What waits comes from `homeWaiting()`.
 */

/** How many rows of a list a part of Home names before its link opens the rest. */
const ROWS = 5;
/** The items beside "Running low" and the counts beside "Stock count". */
const FEW = 3;

/** The first rows of an area's own list in one company, and how many the list has. */
export interface HomeRows<T> {
  entityId: number;
  rows: T[];
  count: number;
}

/** How many a list has: its page where that is all of it, and else the list's own count. */
const countOf = async (
  page: { items: readonly unknown[]; nextCursor: string | null },
  count: () => Promise<number>,
): Promise<number> => (page.nextCursor === null ? page.items.length : await count());

/** What is packed at a company's stores and has not left, the store's own list. */
export async function homeGoodsOut(): Promise<ActionResult<HomeRows<DispatchWorkRowDto>[]>> {
  return toResult('homeGoodsOut', () =>
    eachWhereAllowed('store', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const page = await listDispatchWork(
            context,
            { entityId, view: 'to_do', kind: 'ready', limit: ROWS },
            now,
          );
          const count = await countOf(page, async () => {
            const home = await readInventoryHome(context, { entityId, figures: ['ready'] }, now);
            return home.figures.ready ?? page.items.length;
          });
          return { entityId, rows: page.items, count };
        },
        { name: 'homeGoodsOut' },
      ),
    ),
  );
}

/** The purchase orders on their way, for the day line and the table. */
export async function homeGoodsIn(): Promise<ActionResult<HomeGoodsInDto[]>> {
  return toResult('homeGoodsIn', () =>
    eachWhereAllowed(['store', 'inventory'], (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homeGoodsInQuery(context, now), {
        name: 'homeGoodsIn',
      }),
    ),
  );
}

/** What runs low, the most pressing first. */
export async function homeRunningLow(): Promise<
  ActionResult<(RunningLowPageDto & { entityId: number })[]>
> {
  return toResult('homeRunningLow', () =>
    eachWhereAllowed(['store', 'inventory'], (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          return { entityId, ...(await listRunningLow(context, { entityId, limit: FEW }, now)) };
        },
        { name: 'homeRunningLow' },
      ),
    ),
  );
}

/** The stock counts not finished yet, with how far each is. */
export async function homeOpenCounts(): Promise<ActionResult<HomeRows<CountWorkRowDto>[]>> {
  return toResult('homeOpenCounts', () =>
    eachWhereAllowed('store', (principal, scope) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const page = await listCountWork(context, { entityId, view: 'open', limit: FEW });
          const count = await countOf(page, async () => {
            const tabs = await readCountTabs(context, { entityId });
            return tabs.open;
          });
          return { entityId, rows: page.items, count };
        },
        { name: 'homeOpenCounts' },
      ),
    ),
  );
}

/** What is to be picked, oldest first, with how much there is and what does not move. */
export async function homeStore(): Promise<
  ActionResult<
    {
      entityId: number;
      toPick: DispatchWorkRowDto[];
      figures: InventoryHomeDto['figures'];
      /** A live count hides some shelves from this person, and the figures leave them out. */
      hiddenByCount: boolean;
    }[]
  >
> {
  return toResult('homeStore', () =>
    eachWhereAllowed('inventory', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const page = await listDispatchWork(
            context,
            { entityId, view: 'to_do', kind: 'to_pick', limit: ROWS },
            now,
          );
          const home = await readInventoryHome(
            context,
            { entityId, figures: ['toPick', 'noMovement'] },
            now,
          );
          const { figures, hiddenByCount } = home;
          return { entityId, toPick: page.items, figures, hiddenByCount };
        },
        { name: 'homeStore' },
      ),
    ),
  );
}

const schedule = (day: 'today' | 'tomorrow') => () =>
  eachWhereAllowed('project', (principal, scope, now) =>
    executeQuery(principal, scope, (context) => homeSchedule(context, { day }, now), {
      name: 'homeSchedule',
    }),
  );

/** Today's visits as the schedule has them, a lane for each person. */
export async function homeScheduleToday(): Promise<ActionResult<HomeScheduleDto[]>> {
  return toResult('homeScheduleToday', schedule('today'));
}

export async function homeScheduleTomorrow(): Promise<ActionResult<HomeScheduleDto[]>> {
  return toResult('homeScheduleTomorrow', schedule('tomorrow'));
}

/** The rooftop projects at each of their stages, as the board's lanes count them. */
export async function homeStages(): Promise<
  ActionResult<{ entityId: number; lanes: ProjectLaneDto[] }[]>
> {
  return toResult('homeStages', () =>
    eachWhereAllowed('project', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const board = await readProjectBoard(
            context,
            { view: 'steps', entityId, flow: 'surya_ghar' },
            now,
          );
          return { entityId, lanes: board.lanes.filter((lane) => lane.flow === 'surya_ghar') };
        },
        { name: 'homeStages' },
      ),
    ),
  );
}

/** Who is at work today, for the Project Manager. */
export async function homeTeamToday(): Promise<ActionResult<HomePeopleDto[]>> {
  return toResult('homeTeamToday', () =>
    eachWhereAllowed('project', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homePeople(context, {}, now), {
        name: 'homeTeamToday',
      }),
    ),
  );
}

/**
 * The engineer's own visits, and what the job of this hour or the next one today needs. While one
 * runs over there are two jobs: that one, and the next, which is theirs once another company's
 * visit has begun.
 */
export interface HomeFieldDay {
  entityId: number;
  visits: HomeOwnVisitsDto;
  /** A job whose goods and checks are not theirs to read is not among them. */
  jobs: HomeJobDto[];
}

export async function homeFieldDay(): Promise<ActionResult<HomeFieldDay[]>> {
  return toResult('homeFieldDay', () =>
    eachWhereAllowed('field', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const visits = await homeOwnVisits(context, now);
          const { marks } = visits.lane;
          const visit = currentVisit(marks, now);
          const next =
            visit !== undefined && isOver(visit, now) ? comingVisit(marks, now) : undefined;
          const jobs: HomeJobDto[] = [];
          for (const projectId of new Set([visit?.opens ?? [], next?.opens ?? []].flat())) {
            // A visit may be booked for somebody who is not among the project's people.
            const job = await whereAllowed(
              () => homeJob(context, { projectId }),
              ['forbidden', 'not_found'],
            );
            if (job !== undefined) jobs.push(job);
          }
          return { entityId, visits, jobs };
        },
        { name: 'homeFieldDay' },
      ),
    ),
  );
}

/** The engineer's own month at work and their claims. */
export interface HomeOwnWork {
  month: MyAttendanceMonthDto | null;
  /** Their claims waiting for an answer, and approved but not paid. */
  claims: { waiting: string[]; toPay: string; toPayCount: number } | null;
}

export async function homeOwnWork(): Promise<ActionResult<HomeOwnWork[]>> {
  return toResult('homeOwnWork', () =>
    eachWhereAllowed('field', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context): Promise<HomeOwnWork> => {
          const month = await whereAllowed(() =>
            readMyAttendanceMonth(context, { month: istDay(now).slice(0, 7) }, now),
          );
          const own = await whereAllowed(() => getMyExpenses(context));
          return {
            month: month ?? null,
            claims:
              own === undefined
                ? null
                : {
                    waiting: own.claims
                      .filter((c) => c.state === 'submitted' || c.state === 'manager_approved')
                      .map((c) => c.total),
                    toPay: own.toPay.total,
                    toPayCount: own.toPay.claims,
                  },
          };
        },
        { name: 'homeOwnWork' },
      ),
    ),
  );
}

/** The sums beside Accounts' lines, the reminders sent today and when Tally was last read. */
export async function homeMoneyDay(): Promise<
  ActionResult<{ entityId: number; work: HomeMoneyWorkDto; lastReadAt: string | null }[]>
> {
  return toResult('homeMoneyDay', () =>
    eachWhereAllowed('accounts', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const [entityId = 0] = scope.entityIds;
          const work = await homeMoneyWork(context, now);
          const last = await whereAllowed(() => readTallyLastRead(context, { entityId }));
          return { entityId, work, lastReadAt: last?.lastReadAt ?? null };
        },
        { name: 'homeMoneyDay' },
      ),
    ),
  );
}

/** The customers with the oldest money past its date. */
export async function homeWhoToAsk(): Promise<ActionResult<HomeWhoToAskDto[]>> {
  return toResult('homeWhoToAsk', () =>
    eachWhereAllowed('accounts', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homeWhoToAskQuery(context, now), {
        name: 'homeWhoToAsk',
      }),
    ),
  );
}

/** The dealers over their limit, the first of them by name. */
export async function homeDealersOver(): Promise<ActionResult<HomeWaitingDto[]>> {
  return toResult('homeDealersOver', () =>
    eachWhereAllowed('accounts', (principal, scope, now) =>
      executeQuery(principal, scope, (context) => homeDealersOverLimit(context, {}, now), {
        name: 'homeDealersOver',
      }),
    ),
  );
}

/** How far the month that has just ended is, step by step; null for a step not theirs to see. */
export interface HomeMonthEnd {
  entityId: number;
  /** The month that has ended, `YYYY-MM`. */
  month: string;
  /** The month-end stock still to be recorded. */
  stock: TallyWorkCountsDto['monthsToRecord'];
  /**
   * Whether the month's incentives are confirmed, null while the month is not closed; and null as a
   * whole where they are not the reader's to see, or the company had nobody on its staff that month.
   */
  incentives: { confirmed: boolean | null } | null;
  /** The month's salary sheet: when it was made, or null while it is not. */
  salarySheet: { madeAt: string | null } | null;
}

const monthEnd = (section: 'accounts' | 'hr') => () =>
  eachWhereAllowed(section, (principal, scope, now) =>
    executeQuery(
      principal,
      scope,
      async (context): Promise<HomeMonthEnd> => {
        const [entityId = 0] = scope.entityIds;
        const month = previousMonth(istDay(now).slice(0, 7));
        const counts =
          section === 'accounts'
            ? await whereAllowed(() => readTallyWorkCounts(context, { entityId }, now))
            : undefined;
        const toRecord = counts?.monthsToRecord ?? null;
        const closed =
          section === 'hr'
            ? await whereAllowed(() => listIncentiveMonths(context, { entityId }))
            : undefined;
        const sheets = await whereAllowed(() => listSalarySheets(context, { entityId }, now));
        const sheet = sheets?.items.find((s) => s.month === month);
        // The sheets begin with the month the company's first person joined.
        const hadPeople = sheets === undefined || sheets.items.length > 0;
        return {
          entityId,
          month,
          // On a company's first days the month before it is not one to record.
          stock: toRecord === null || !(await homeHadStock(context, now)) ? null : toRecord,
          incentives:
            closed === undefined || !hadPeople
              ? null
              : { confirmed: closed.months.find((m) => m.month === month)?.confirmed ?? null },
          salarySheet: sheet === undefined ? null : { madeAt: sheet.current?.madeAt ?? null },
        };
      },
      { name: 'homeMonthEnd' },
    ),
  );

export async function homeAccountsMonth(): Promise<ActionResult<HomeMonthEnd[]>> {
  return toResult('homeAccountsMonth', monthEnd('accounts'));
}

export async function homeHrMonth(): Promise<ActionResult<HomeMonthEnd[]>> {
  return toResult('homeHrMonth', monthEnd('hr'));
}

/** Each leave to decide with what is weighed beside it. */
export async function homeLeaves(): Promise<ActionResult<HomeLeaveAskedDto[]>> {
  return toResult('homeLeaves', () =>
    eachWhereAllowed('hr', (principal, scope) =>
      executeQuery(principal, scope, (context) => homeLeaveAsked(context, { limit: ROWS }), {
        name: 'homeLeaves',
      }),
    ),
  );
}

/** The day's people for HR, with the role of each who is not in yet. */
export async function homeStaffToday(): Promise<
  ActionResult<{ people: HomePeopleDto; roles: HomePersonRoleDto[] }[]>
> {
  return toResult('homeStaffToday', () =>
    eachWhereAllowed('hr', (principal, scope, now) =>
      executeQuery(
        principal,
        scope,
        async (context) => {
          const people = await homePeople(context, { limit: 10 }, now);
          const roles = await homeRolesOf(context, {
            employeeIds: people.notIn.rows.map((r) => r.id),
          });
          return { people, roles };
        },
        { name: 'homeStaffToday' },
      ),
    ),
  );
}
