'use server';

import {
  ApproveLeaveInput,
  LastDayVisitsInput,
  LeaveVisitsInput,
  type VisitsInTheWayDto,
  AdjustLeaveInput,
  CancelLeaveInput,
  CancelLeavingInput,
  CreateEmployeeInput,
  DeactivateEmployeeInput,
  DecideLeaveInput,
  EmployeeLeavingInput,
  GetEmployeeInput,
  HrChoicesInput,
  LeavePreviewInput,
  LeaveWithdrawalInput,
  ListEmployeesInput,
  ListHolidaysInput,
  ListLeaveTypesInput,
  ListShiftsInput,
  ListStaffInput,
  PersonStandingInput,
  ReinstateEmployeeInput,
  ReadDaysOffInput,
  ReadLeaveAwayInput,
  ReadLeaveRequestInput,
  ReadPersonFiguresInput,
  RequestLeaveInput,
  SetHolidayInput,
  SetLeaveTypeInput,
  SetShiftInput,
  UpdateEmployeeInput,
  WithdrawLeaveInput,
  type DaysOffDto,
  type EmployeeDto,
  type EmployeeLeavingDto,
  type EmployeePageDto,
  type EmployeeSheetDto,
  type HolidayDto,
  type HolidayListDto,
  type HrChoicesDto,
  type LeaveAwayDto,
  type LeaveDecisionDto,
  type LeaveMovementDto,
  type LeavePreviewDto,
  type LeaveDecidedDto,
  type LeaveRequestDto,
  type LeaveScreenDto,
  type LeaveTypeDto,
  type LeaveTypeListDto,
  type LeaveWithdrawalDto,
  type LeaveWithdrawnDto,
  type PersonFiguresDto,
  type LeftSignInsDto,
  type NightClosedDto,
  type PersonStandingDto,
  type ShiftDto,
  type ShiftListDto,
  type StaffPageDto,
  type ShiftPeopleDto,
} from '@shakti/contracts';
import {
  adjustLeave as adjustLeaveCommand,
  approveLeave as approveLeaveCommand,
  cancelLeave as cancelLeaveCommand,
  cancelLeaving as cancelLeavingCommand,
  countShiftPeople as countShiftPeopleQuery,
  createEmployee as createEmployeeCommand,
  deactivateEmployee as deactivateEmployeeCommand,
  executeCommand,
  executeQuery,
  getEmployee as getEmployeeQuery,
  getHrChoices as getHrChoicesQuery,
  getLeaveScreen as getLeaveScreenQuery,
  getLeaveWithdrawal as getLeaveWithdrawalQuery,
  listEmployees as listEmployeesQuery,
  listHolidays as listHolidaysQuery,
  listLeaveTypes as listLeaveTypesQuery,
  listLeftSignIns as listLeftSignInsQuery,
  listNightClosed as listNightClosedQuery,
  listShifts as listShiftsQuery,
  listStaff as listStaffQuery,
  readEmployeeLeaving as readEmployeeLeavingQuery,
  readPersonStanding as readPersonStandingQuery,
  readLastDayVisits as readLastDayVisitsQuery,
  readLeaveVisits as readLeaveVisitsQuery,
  reinstateEmployee as reinstateEmployeeCommand,
  readDaysOff as readDaysOffQuery,
  readLeaveAway as readLeaveAwayQuery,
  readLeavePreview as readLeavePreviewQuery,
  readLeaveRequest as readLeaveRequestQuery,
  readPersonFigures as figuresQuery,
  rejectLeave as rejectLeaveCommand,
  requestLeave as requestLeaveCommand,
  setHoliday as setHolidayCommand,
  setLeaveType as setLeaveTypeCommand,
  setShift as setShiftCommand,
  updateEmployee as updateEmployeeCommand,
  withdrawLeave as withdrawLeaveCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, testNow, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for HR1's screens (docs/03-roadmap-appendix/phase5.md §5):
// parse → request context → command or query → DTO. Every one runs in the caller's own request,
// the companies they act in: the commands check the company named, and a group setting needs a
// request covering every company.

async function hrCommand<T>(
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

export async function createEmployee(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmployeeDto>> {
  return hrCommand(
    'createEmployee',
    CreateEmployeeInput,
    createEmployeeCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function updateEmployee(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmployeeDto>> {
  return hrCommand(
    'updateEmployee',
    UpdateEmployeeInput,
    updateEmployeeCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function deactivateEmployee(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmployeeDto>> {
  return hrCommand(
    'deactivateEmployee',
    DeactivateEmployeeInput,
    deactivateEmployeeCommand,
    rawInput,
    idempotencyKey,
  );
}

/** A last day that is not over yet is taken back. */
export async function cancelLeaving(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmployeeDto>> {
  return hrCommand(
    'cancelLeaving',
    CancelLeavingInput,
    cancelLeavingCommand,
    rawInput,
    idempotencyKey,
  );
}

/** The same staff record goes on, from the day the person is back. */
export async function reinstateEmployee(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmployeeDto>> {
  return hrCommand(
    'reinstateEmployee',
    ReinstateEmployeeInput,
    reinstateEmployeeCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setShift(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ShiftDto>> {
  return hrCommand('setShift', SetShiftInput, setShiftCommand, rawInput, idempotencyKey);
}

export async function setHoliday(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<HolidayDto>> {
  return hrCommand('setHoliday', SetHolidayInput, setHolidayCommand, rawInput, idempotencyKey);
}

export async function setLeaveType(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveTypeDto>> {
  return hrCommand(
    'setLeaveType',
    SetLeaveTypeInput,
    setLeaveTypeCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function requestLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveRequestDto>> {
  return hrCommand(
    'requestLeave',
    RequestLeaveInput,
    requestLeaveCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function approveLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveDecidedDto>> {
  return hrCommand(
    'approveLeave',
    ApproveLeaveInput,
    approveLeaveCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function rejectLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveDecidedDto>> {
  return hrCommand('rejectLeave', DecideLeaveInput, rejectLeaveCommand, rawInput, idempotencyKey);
}

export async function cancelLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveRequestDto>> {
  return hrCommand('cancelLeave', CancelLeaveInput, cancelLeaveCommand, rawInput, idempotencyKey);
}

/** HR cancels approved leave, whole or its days after a last day kept. */
export async function withdrawLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveWithdrawnDto>> {
  return hrCommand(
    'withdrawLeave',
    WithdrawLeaveInput,
    withdrawLeaveCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function adjustLeave(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeaveMovementDto>> {
  return hrCommand('adjustLeave', AdjustLeaveInput, adjustLeaveCommand, rawInput, idempotencyKey);
}

/** HR › People, a page at a time. */
export async function listEmployees(rawInput: unknown): Promise<ActionResult<EmployeePageDto>> {
  return toResult('listEmployees', async () => {
    const principal = await signedIn();
    const input = parseInput(ListEmployeesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listEmployeesQuery(ctx, input), {
      name: 'listEmployees',
    });
  });
}

/** A person's page. */
export async function getEmployee(rawInput: unknown): Promise<ActionResult<EmployeeSheetDto>> {
  return toResult('getEmployee', async () => {
    const principal = await signedIn();
    const input = parseInput(GetEmployeeInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => getEmployeeQuery(ctx, input), {
      name: 'getEmployee',
    });
  });
}

/** What HR's employee form offers for one company. */
export async function getHrChoices(rawInput: unknown): Promise<ActionResult<HrChoicesDto>> {
  return toResult('getHrChoices', async () => {
    const principal = await signedIn();
    const input = parseInput(HrChoicesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => getHrChoicesQuery(ctx, input), {
      name: 'getHrChoices',
    });
  });
}

/** HR › Leave: the caller's own leave and what waits for their decision. */
export async function getLeaveScreen(): Promise<ActionResult<LeaveScreenDto>> {
  return toResult('getLeaveScreen', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => getLeaveScreenQuery(ctx), {
      name: 'getLeaveScreen',
    });
  });
}

/** What cancelling approved leave would do, shown before HR confirms it. */
export async function getLeaveWithdrawal(
  rawInput: unknown,
): Promise<ActionResult<LeaveWithdrawalDto>> {
  return toResult('getLeaveWithdrawal', async () => {
    const principal = await signedIn();
    const input = parseInput(LeaveWithdrawalInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => getLeaveWithdrawalQuery(ctx, input), {
      name: 'getLeaveWithdrawal',
    });
  });
}

export async function listShifts(rawInput: unknown): Promise<ActionResult<ShiftListDto>> {
  return toResult('listShifts', async () => {
    const principal = await signedIn();
    const input = parseInput(ListShiftsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listShiftsQuery(ctx, input), {
      name: 'listShifts',
    });
  });
}

/** How many people of the companies viewed work each shift, and how many have none. */
export async function countShiftPeople(): Promise<ActionResult<ShiftPeopleDto>> {
  return toResult('countShiftPeople', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => countShiftPeopleQuery(ctx), {
      name: 'countShiftPeople',
    });
  });
}

export async function listLeaveTypes(rawInput: unknown): Promise<ActionResult<LeaveTypeListDto>> {
  return toResult('listLeaveTypes', async () => {
    const principal = await signedIn();
    const input = parseInput(ListLeaveTypesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listLeaveTypesQuery(ctx, input), {
      name: 'listLeaveTypes',
    });
  });
}

export async function listHolidays(rawInput: unknown): Promise<ActionResult<HolidayListDto>> {
  return toResult('listHolidays', async () => {
    const principal = await signedIn();
    const input = parseInput(ListHolidaysInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listHolidaysQuery(ctx, input), {
      name: 'listHolidays',
    });
  });
}

/** What HR is told of a person's sign-in before it marks them as left. */
export async function readEmployeeLeaving(
  rawInput: unknown,
): Promise<ActionResult<EmployeeLeavingDto>> {
  return toResult('readEmployeeLeaving', async () => {
    const principal = await signedIn();
    const input = parseInput(EmployeeLeavingInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readEmployeeLeavingQuery(ctx, input), {
      name: 'readEmployeeLeaving',
    });
  });
}

/** The working days leave would take and what is then left, before it is asked for. */
export async function readLeavePreview(rawInput: unknown): Promise<ActionResult<LeavePreviewDto>> {
  return toResult('readLeavePreview', async () => {
    const principal = await signedIn();
    const input = parseInput(LeavePreviewInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readLeavePreviewQuery(ctx, input), {
      name: 'readLeavePreview',
    });
  });
}

/** What still stands in the name of a person who leaves or left. */
export async function readPersonStanding(
  rawInput: unknown,
): Promise<ActionResult<PersonStandingDto>> {
  return toResult('readPersonStanding', async () => {
    const principal = await signedIn();
    const input = parseInput(PersonStandingInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readPersonStandingQuery(ctx, input), {
      name: 'readPersonStanding',
    });
  });
}

/** The days that are no working day for a person, for the calendar they pick leave on. */
export async function readDaysOff(rawInput: unknown): Promise<ActionResult<DaysOffDto>> {
  return toResult('readDaysOff', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadDaysOffInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readDaysOffQuery(ctx, input), {
      name: 'readDaysOff',
    });
  });
}

/** Who left and can still sign in, for whoever manages people. */
export async function listLeftSignIns(): Promise<ActionResult<LeftSignInsDto>> {
  return toResult('listLeftSignIns', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listLeftSignInsQuery(ctx), {
      name: 'listLeftSignIns',
    });
  });
}

/** The visits that stand in the days of a leave, for the question before it is approved. */
export async function readLeaveVisits(rawInput: unknown): Promise<ActionResult<VisitsInTheWayDto>> {
  return toResult('readLeaveVisits', async () => {
    const principal = await signedIn();
    const input = parseInput(LeaveVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readLeaveVisitsQuery(ctx, input), {
      name: 'readLeaveVisits',
    });
  });
}

/** The visits after a last day, for the question before it is saved. */
export async function readLastDayVisits(
  rawInput: unknown,
): Promise<ActionResult<VisitsInTheWayDto>> {
  return toResult('readLastDayVisits', async () => {
    const principal = await signedIn();
    const input = parseInput(LastDayVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readLastDayVisitsQuery(ctx, input), {
      name: 'readLastDayVisits',
    });
  });
}

/** Who is on approved leave between two days, for whoever decides leave. */
export async function readLeaveAway(rawInput: unknown): Promise<ActionResult<LeaveAwayDto>> {
  return toResult('readLeaveAway', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadLeaveAwayInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readLeaveAwayQuery(ctx, input), {
      name: 'readLeaveAway',
    });
  });
}

/** Whose sign-in the last night closed because they left, for the Executives and HR. */
export async function listNightClosed(): Promise<ActionResult<NightClosedDto[]>> {
  return toResult('listNightClosed', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listNightClosedQuery(ctx), {
      name: 'listNightClosed',
    });
  });
}

/** One leave request, for the page it is decided on. */
export async function readLeaveRequest(rawInput: unknown): Promise<ActionResult<LeaveDecisionDto>> {
  return toResult('readLeaveRequest', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadLeaveRequestInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readLeaveRequestQuery(ctx, input), {
      name: 'readLeaveRequest',
    });
  });
}

/** HR › Staff: who lacks something, who works here and who left, by name, a page at a time. */
export async function listStaff(rawInput: unknown): Promise<ActionResult<StaffPageDto>> {
  return toResult('listStaff', async () => {
    const principal = await signedIn();
    const input = parseInput(ListStaffInput, rawInput);
    const { requestId } = await requestMeta();
    const now = (await testNow()) ?? new Date();
    return executeQuery(principal, { requestId }, (ctx) => listStaffQuery(ctx, input, now), {
      name: 'listStaff',
    });
  });
}

/** What a person's page says beside their record: only what its reader may have is in it. */
export async function readPersonFigures(
  rawInput: unknown,
): Promise<ActionResult<PersonFiguresDto>> {
  return toResult('readPersonFigures', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadPersonFiguresInput, rawInput);
    const { requestId } = await requestMeta();
    const now = (await testNow()) ?? new Date();
    return executeQuery(principal, { requestId }, (ctx) => figuresQuery(ctx, input, now), {
      name: 'readPersonFigures',
    });
  });
}
