'use server';

import {
  ListAttendanceSitesInput,
  ListCheckInsToReviewInput,
  ListRegularisationsInput,
  ReadMyAttendanceMonthInput,
  ReadTeamAttendanceDayInput,
  ReadTeamAttendanceMonthInput,
  RegularisationIdInput,
  RejectRegularisationInput,
  RequestRegularisationInput,
  ReviewCheckInsInput,
  SetAttendanceSiteInput,
  type AttendanceSiteDto,
  type AttendanceSiteListDto,
  type CheckInReviewsDto,
  type CheckInsToReviewDto,
  type MyAttendanceMonthDto,
  type RegularisationDecidedDto,
  type RegularisationDto,
  type RegularisationListDto,
  type TeamAttendanceDayDto,
  type TeamAttendanceMonthDto,
} from '@shakti/contracts';
import {
  approveRegularisation as approveRegularisationCommand,
  cancelRegularisation as cancelRegularisationCommand,
  executeCommand,
  executeQuery,
  listAttendanceSites as listAttendanceSitesQuery,
  listCheckInsToReview as listCheckInsToReviewQuery,
  listRegularisations as listRegularisationsQuery,
  readMyAttendanceMonth as readMyAttendanceMonthQuery,
  readTeamAttendanceDay as readTeamAttendanceDayQuery,
  readTeamAttendanceMonth as readTeamAttendanceMonthQuery,
  rejectRegularisation as rejectRegularisationCommand,
  requestRegularisation as requestRegularisationCommand,
  reviewCheckIns as reviewCheckInsCommand,
  setAttendanceSite as setAttendanceSiteCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for HR2's screens (docs/03-roadmap-appendix/phase5.md §7.4):
// My attendance, Team attendance and HR › Offices. Parse → request context → command or query →
// DTO, each in the caller's own request; the commands check the company and the scope again.

async function attendanceCommand<T>(
  action: string,
  schema: Schema<unknown>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as T;
  });
}

export async function requestRegularisation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RegularisationDto>> {
  return attendanceCommand(
    'requestRegularisation',
    RequestRegularisationInput,
    requestRegularisationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function approveRegularisation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RegularisationDecidedDto>> {
  return attendanceCommand(
    'approveRegularisation',
    RegularisationIdInput,
    approveRegularisationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function rejectRegularisation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RegularisationDecidedDto>> {
  return attendanceCommand(
    'rejectRegularisation',
    RejectRegularisationInput,
    rejectRegularisationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function cancelRegularisation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RegularisationDto>> {
  return attendanceCommand(
    'cancelRegularisation',
    RegularisationIdInput,
    cancelRegularisationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function reviewCheckIns(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CheckInReviewsDto>> {
  return attendanceCommand(
    'reviewCheckIns',
    ReviewCheckInsInput,
    reviewCheckInsCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setAttendanceSite(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<AttendanceSiteDto>> {
  return attendanceCommand(
    'setAttendanceSite',
    SetAttendanceSiteInput,
    setAttendanceSiteCommand,
    rawInput,
    idempotencyKey,
  );
}

/** My attendance: one month of the caller's own days. */
export async function readMyAttendanceMonth(
  rawInput: unknown,
): Promise<ActionResult<MyAttendanceMonthDto>> {
  return toResult('readMyAttendanceMonth', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadMyAttendanceMonthInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readMyAttendanceMonthQuery(ctx, input), {
      name: 'readMyAttendanceMonth',
    });
  });
}

/** Team attendance, one day. */
export async function readTeamAttendanceDay(
  rawInput: unknown,
): Promise<ActionResult<TeamAttendanceDayDto>> {
  return toResult('readTeamAttendanceDay', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadTeamAttendanceDayInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readTeamAttendanceDayQuery(ctx, input), {
      name: 'readTeamAttendanceDay',
    });
  });
}

/** Team attendance, one month's totals. */
export async function readTeamAttendanceMonth(
  rawInput: unknown,
): Promise<ActionResult<TeamAttendanceMonthDto>> {
  return toResult('readTeamAttendanceMonth', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadTeamAttendanceMonthInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (ctx) => readTeamAttendanceMonthQuery(ctx, input),
      { name: 'readTeamAttendanceMonth' },
    );
  });
}

/** The check-ins waiting for review in a company. */
export async function listCheckInsToReview(
  rawInput: unknown,
): Promise<ActionResult<CheckInsToReviewDto>> {
  return toResult('listCheckInsToReview', async () => {
    const principal = await signedIn();
    const input = parseInput(ListCheckInsToReviewInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listCheckInsToReviewQuery(ctx, input), {
      name: 'listCheckInsToReview',
    });
  });
}

/** Requests to correct a day: those waiting in a company, or the caller's own. */
export async function listRegularisations(
  rawInput: unknown,
): Promise<ActionResult<RegularisationListDto>> {
  return toResult('listRegularisations', async () => {
    const principal = await signedIn();
    const input = parseInput(ListRegularisationsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listRegularisationsQuery(ctx, input), {
      name: 'listRegularisations',
    });
  });
}

/** HR › Offices: a company's offices and hubs. */
export async function listAttendanceSites(
  rawInput: unknown,
): Promise<ActionResult<AttendanceSiteListDto>> {
  return toResult('listAttendanceSites', async () => {
    const principal = await signedIn();
    const input = parseInput(ListAttendanceSitesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listAttendanceSitesQuery(ctx, input), {
      name: 'listAttendanceSites',
    });
  });
}
