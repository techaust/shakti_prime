import {
  HOME_TEAM_LANES_MAX,
  HomeScheduleDto,
  HomeScheduleInput,
  type ApprovalsGroup,
  type ApprovalsRowDto,
  type HomeWaitingDto,
  type HomeWaitingKind,
} from '@shakti/contracts';
import { addDays } from '../../projects/schedule';
import { parseQueryInput } from '../parse-input';
import { readApprovalsQueue } from '../projects/approvals-queue';
import { scheduleBoard, scheduleCounts, scheduleQueue } from '../projects/schedule-board';
import { areaPage, areaWaiting, type AreaWords } from './area-list';
import { homeToday, oneCompany, readList, waiting, waitingPage, type HomeCtx } from './waiting';

// The Project Manager's part of the homes of the work (docs/runs/phase7/vs-home-work.md, point 15):
// a day of the visit schedule with its clashes, the projects whose step has no visit, and what waits
// in Papers and approvals. Each is the area's own read cut to Home's shape, so a number here is the
// number of the list it opens. Projects past their days are `homeLateProjects()`, the subsidy by
// stage the lanes of `readProjectBoard()`.

/**
 * One day of the schedule for whoever books visits (`projects.schedule.write`): the visits and the
 * clashes of its board, those not over yet as its band counts them, and a lane for each person who
 * has a visit or is away. Why somebody is away is left out, and nobody is proposed as free.
 */
export async function homeSchedule(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeScheduleDto> {
  const input = parseQueryInput(HomeScheduleInput, rawInput, 'home.schedule');
  const entityId = oneCompany(ctx);
  const today = homeToday(now).day;
  const day = input.day === 'today' ? today : addDays(today, 1);
  const board = await scheduleBoard(ctx, { entityId, firstDay: day, days: 1 }, now);
  const members = new Map(board.crewMembers.map((c) => [c.crewId, c.memberIds]));
  const visits = board.slots.map((s) => ({
    people: s.engineerId === null ? (members.get(s.crewId ?? '') ?? []) : [s.engineerId],
    conflicts: s.state === 'done' ? [] : s.conflicts,
    visit: {
      id: s.id,
      projectId: s.projectId,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      state: s.state,
      name: s.customerName,
      place: s.village,
      step: { key: s.stepKey, title: s.stepTitle },
    },
  }));
  const lanes = board.rows.flatMap((row) => {
    // What is done clashes with nothing any more, as on the schedule; and of a crew only whoever
    // cannot go has the clash.
    const own = visits
      .filter((v) => v.people.includes(row.id))
      .map(({ visit, conflicts }) => {
        const theirs = conflicts.filter((c) => c.personId === row.id);
        return {
          ...visit,
          clashes: theirs.length > 0,
          gone: theirs.some((c) => c.kind === 'cannot_go')
            ? ('left' as const)
            : theirs.some((c) => c.kind === 'no_sign_in')
              ? ('no_sign_in' as const)
              : null,
          clashesWith: [...new Set(theirs.flatMap((c) => c.slotId ?? []))],
        };
      });
    const away = board.away
      .filter((a) => a.personId === row.id)
      .map(({ startsAt, endsAt }) => ({ startsAt, endsAt }));
    return own.length === 0 && away.length === 0
      ? []
      : [{ person: { id: row.id, name: row.name }, visits: own, away }];
  });
  // A lane with a clash is never the one left out, nor one with a visit for one who is away.
  const weight = (l: (typeof lanes)[number]) =>
    l.visits.some((v) => v.clashes) ? 0 : l.visits.length > 0 ? 1 : 2;
  const shown = new Set(
    [...lanes].sort((a, b) => weight(a) - weight(b)).slice(0, HOME_TEAM_LANES_MAX),
  );
  return HomeScheduleDto.parse({
    entityId,
    day,
    visits: visits.length,
    clashing: visits.filter((v) => v.conflicts.length > 0 && new Date(v.visit.endsAt) > now).length,
    lanes: lanes.filter((l) => shown.has(l)),
    moreLanes: lanes.length - shown.size,
  });
}

/**
 * The projects whose step has no visit booked, the longest waiting first, as the schedule's queue
 * lists them. The queue shows a hundred at most; the count is all of them (`scheduleCounts()`),
 * the number beside its tab.
 */
export async function homeVisitsToBook(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.visits_to_book');
  const entityId = oneCompany(ctx);
  const { items } = await scheduleQueue(ctx, { entityId }, now);
  const { companies } = await scheduleCounts(ctx);
  const set = readList(
    items.map((i) => ({ ...i, id: i.projectId, at: new Date(i.waitingSince) })),
    page,
  );
  return waiting(
    'visits_to_book',
    entityId,
    { ...set, count: companies.find((c) => c.entityId === entityId)?.waiting ?? set.count },
    (r) => ({
      projectId: r.projectId,
      number: r.projectNo,
      name: r.customerName,
      place: r.village,
      step: { key: r.stepKey, title: r.stepTitle },
    }),
  );
}

/** What the reader may do now in one group of Papers and approvals, the longest waiting first. */
async function ofQueue(
  ctx: HomeCtx,
  rawInput: unknown,
  kind: HomeWaitingKind,
  group: ApprovalsGroup,
  words: (r: ApprovalsRowDto) => AreaWords,
): Promise<HomeWaitingDto> {
  const page = areaPage(rawInput, `home.${kind}`);
  const entityId = oneCompany(ctx);
  const list = await readApprovalsQueue(ctx, { entityId, side: 'todo', group, ...page });
  return areaWaiting(kind, entityId, {
    count: list.counts.todo,
    rows: list.rows.map((r) => ({
      id: r.id,
      at: r.since,
      number: r.projectNo,
      name: r.customerName,
      place: r.village,
      projectId: r.projectId,
      mayDecide: r.action !== null,
      ...words(r),
    })),
    next: list.nextCursor,
  });
}

/**
 * The quality checks that wait for the reader's sign-off (`projects.qc.signoff`): filled in by
 * somebody else, at the step their project stands at. One's own is not here: someone else signs it.
 */
export const homeChecksToSign = (ctx: HomeCtx, rawInput: unknown = {}): Promise<HomeWaitingDto> =>
  ofQueue(ctx, rawInput, 'checks_to_sign', 'check', (r) =>
    r.kind === 'check_to_sign' ? { step: { key: r.stepKey, title: r.stepTitle } } : {},
  );

/**
 * The approvals of the subsidy that are the reader's to send: those whose papers are all there, and
 * those sent back to put right, which the same list holds.
 */
export const homeApprovalsToSend = (
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> =>
  ofQueue(ctx, rawInput, 'approvals_to_send', 'approval', (r) =>
    'gate' in r ? { step: { key: r.gate, title: null } } : {},
  );

/** The customers' papers that wait to be filed, those the reader may open and file. */
export const homePapersToFile = (ctx: HomeCtx, rawInput: unknown = {}): Promise<HomeWaitingDto> =>
  ofQueue(ctx, rawInput, 'papers_to_file', 'paper', () => ({}));
