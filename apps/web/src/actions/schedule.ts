'use server';

import {
  VisitsWithoutPersonInput,
  type VisitsWithoutPersonDto,
  CancelSlotInput,
  CheckVisitInput,
  ConfirmSlotInput,
  DoneSlotInput,
  FindVisitProjectsInput,
  MoveSlotInput,
  ProjectVisitsInput,
  StepVisitsInput,
  VisitBookedCheckInput,
  VisitCancelCheckInput,
  ProposeSlotInput,
  RecordUnavailabilityInput,
  RemoveUnavailabilityInput,
  SaveCrewInput,
  ScheduleBoardInput,
  ScheduleCompanyInput,
  ScheduleQueueInput,
  ScheduleVisitInput,
  SuggestSlotsInput,
  type CrewDto,
  type CrewsDto,
  type ProjectVisitsDto,
  type ScheduleBoardDto,
  type ScheduleCountsDto,
  type ScheduleQueueDto,
  type ScheduleSlotDto,
  type ScheduleVisitDto,
  type SlotSuggestionsDto,
  type UnavailabilityDto,
  type UnavailabilityListDto,
  type StepVisitsDto,
  type VisitBookedCheckDto,
  type VisitCancelCheckDto,
  type VisitCheckDto,
  type VisitContactDto,
  type VisitProjectsDto,
  type VisitsToComeDto,
} from '@shakti/contracts';
import {
  cancelSlot as cancelSlotCommand,
  checkScheduleVisit as checkScheduleVisitQuery,
  confirmSlot as confirmSlotCommand,
  doneSlot as doneSlotCommand,
  executeCommand,
  executeQuery,
  findVisitProjects as findVisitProjectsQuery,
  listCrews as listCrewsQuery,
  listUnavailability as listUnavailabilityQuery,
  moveSlot as moveSlotCommand,
  projectVisits as projectVisitsQuery,
  proposeSlot as proposeSlotCommand,
  readFeatureFlags,
  recordUnavailability as recordUnavailabilityCommand,
  removeUnavailability as removeUnavailabilityCommand,
  saveCrew as saveCrewCommand,
  scheduleBoard as scheduleBoardQuery,
  scheduleCounts as scheduleCountsQuery,
  scheduleQueue as scheduleQueueQuery,
  scheduleVisit as scheduleVisitQuery,
  suggestScheduleSlots as suggestScheduleSlotsQuery,
  visitBookedCheck as visitBookedCheckQuery,
  visitCancelCheck as visitCancelCheckQuery,
  visitContact as visitContactQuery,
  visitsOfStep as visitsOfStepQuery,
  visitsToCome as visitsToComeQuery,
  listVisitsWithoutPerson as listVisitsWithoutPersonQuery,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, testNow, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for J5's scheduling board: parse → request context → command
// or query → DTO, each in a request narrowed to the company the input names.

async function companyCommand<T>(
  action: string,
  schema: Schema<{ entityId: number }>,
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
      { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as T;
  });
}

export async function scheduleBoard(rawInput: unknown): Promise<ActionResult<ScheduleBoardDto>> {
  return toResult('scheduleBoard', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleBoardInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => scheduleBoardQuery(context, input),
      { name: 'scheduleBoard' },
    );
  });
}

/** What waits in every company chosen, for the row that picks one and the tabs. */
export async function scheduleCounts(): Promise<ActionResult<ScheduleCountsDto>> {
  return toResult('scheduleCounts', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => scheduleCountsQuery(context),
      { name: 'scheduleCounts' },
    );
  });
}

/** One visit with the day of whoever makes it, and the time offered when it clashes. */
export async function scheduleVisit(rawInput: unknown): Promise<ActionResult<ScheduleVisitDto>> {
  return toResult('scheduleVisit', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleVisitInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => scheduleVisitQuery(context, input, now),
      { name: 'scheduleVisit' },
    );
  });
}

/** The visits to come whose person cannot come, for whoever gives them to somebody else. */
export async function listVisitsWithoutPerson(
  rawInput: unknown,
): Promise<ActionResult<VisitsWithoutPersonDto>> {
  return toResult('listVisitsWithoutPerson', async () => {
    const principal = await signedIn();
    const input = parseInput(VisitsWithoutPersonInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listVisitsWithoutPersonQuery(context, input),
      { name: 'listVisitsWithoutPerson' },
    );
  });
}

export async function scheduleQueue(rawInput: unknown): Promise<ActionResult<ScheduleQueueDto>> {
  return toResult('scheduleQueue', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleQueueInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => scheduleQueueQuery(context, input, now),
      { name: 'scheduleQueue' },
    );
  });
}

/** The projects a visit can be booked for that match the typed text, the best match first. */
export async function findVisitProjects(
  rawInput: unknown,
): Promise<ActionResult<VisitProjectsDto>> {
  return toResult('findVisitProjects', async () => {
    const principal = await signedIn();
    const input = parseInput(FindVisitProjectsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => findVisitProjectsQuery(context, input),
      { name: 'findVisitProjects' },
    );
  });
}

/** One project's visits, for its page and for the visit form it opens. */
export async function projectVisits(rawInput: unknown): Promise<ActionResult<ProjectVisitsDto>> {
  return toResult('projectVisits', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => projectVisitsQuery(context, input),
      { name: 'projectVisits' },
    );
  });
}

/** What ending the project now would cancel and tell of, for the question before it. */
export async function visitsToCome(rawInput: unknown): Promise<ActionResult<VisitsToComeDto>> {
  return toResult('visitsToCome', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => visitsToComeQuery(context, input),
      { name: 'visitsToCome' },
    );
  });
}

/** The visits that stand for the step a visit is booked for: the form shows them and sends them. */
export async function visitsOfStep(rawInput: unknown): Promise<ActionResult<StepVisitsDto>> {
  return toResult('visitsOfStep', async () => {
    const principal = await signedIn();
    const input = parseInput(StepVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => visitsOfStepQuery(context, input),
      { name: 'visitsOfStep' },
    );
  });
}

/** Whether the customer would be told of a visit booked or moved now, for the form before it. */
export async function visitBookedCheck(
  rawInput: unknown,
): Promise<ActionResult<VisitBookedCheckDto>> {
  return toResult('visitBookedCheck', async () => {
    const principal = await signedIn();
    const input = parseInput(VisitBookedCheckInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => visitBookedCheckQuery(context, input),
      { name: 'visitBookedCheck' },
    );
  });
}

/** Whether the customer would be told of a visit cancelled now, for the question before a cancel. */
export async function visitCancelCheck(
  rawInput: unknown,
): Promise<ActionResult<VisitCancelCheckDto>> {
  return toResult('visitCancelCheck', async () => {
    const principal = await signedIn();
    const input = parseInput(VisitCancelCheckInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => visitCancelCheckQuery(context, input),
      { name: 'visitCancelCheck' },
    );
  });
}

/** The customer's number for a visit's details; null for a person who may not read the customer. */
export async function visitContact(rawInput: unknown): Promise<ActionResult<VisitContactDto>> {
  return toResult('visitContact', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectVisitsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => visitContactQuery(context, input),
      { name: 'visitContact' },
    );
  });
}

export async function listCrews(rawInput: unknown): Promise<ActionResult<CrewsDto>> {
  return toResult('listCrews', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleCompanyInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listCrewsQuery(context, input),
      { name: 'listCrews' },
    );
  });
}

export async function listUnavailability(
  rawInput: unknown,
): Promise<ActionResult<UnavailabilityListDto>> {
  return toResult('listUnavailability', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleCompanyInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listUnavailabilityQuery(context, input),
      { name: 'listUnavailability' },
    );
  });
}

/** A planned visit's conflicts, named before a person saves it. */
export async function checkScheduleVisit(rawInput: unknown): Promise<ActionResult<VisitCheckDto>> {
  return toResult('checkScheduleVisit', async () => {
    const principal = await signedIn();
    const input = parseInput(CheckVisitInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => checkScheduleVisitQuery(context, input),
      { name: 'checkScheduleVisit' },
    );
  });
}

/** Free times for a project's visit, from now (the journeys' clock on a local runtime). */
export async function suggestScheduleSlots(
  rawInput: unknown,
): Promise<ActionResult<SlotSuggestionsDto>> {
  return toResult('suggestScheduleSlots', async () => {
    const principal = await signedIn();
    const input = parseInput(SuggestSlotsInput, rawInput);
    const { requestId } = await requestMeta();
    const now = (await testNow()) ?? new Date();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => suggestScheduleSlotsQuery(context, input, now),
      { name: 'suggestScheduleSlots' },
    );
  });
}

/** Whether the board's map is on for the company (`schedule_map`, F1's feature flags; off by default). */
export async function scheduleMapOn(rawInput: unknown): Promise<ActionResult<boolean>> {
  return toResult('scheduleMapOn', async () => {
    const principal = await signedIn();
    const input = parseInput(ScheduleCompanyInput, rawInput);
    const { requestId } = await requestMeta();
    const flags = await executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readFeatureFlags(context),
      { name: 'scheduleMapOn' },
    );
    return flags.schedule_map === true;
  });
}

export async function proposeSlot(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return companyCommand(
    'proposeSlot',
    ProposeSlotInput,
    proposeSlotCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function confirmSlot(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return companyCommand(
    'confirmSlot',
    ConfirmSlotInput,
    confirmSlotCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function moveSlot(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return companyCommand('moveSlot', MoveSlotInput, moveSlotCommand, rawInput, idempotencyKey);
}

export async function cancelSlot(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return companyCommand('cancelSlot', CancelSlotInput, cancelSlotCommand, rawInput, idempotencyKey);
}

export async function doneSlot(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return companyCommand('doneSlot', DoneSlotInput, doneSlotCommand, rawInput, idempotencyKey);
}

export async function saveCrew(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CrewDto>> {
  return companyCommand('saveCrew', SaveCrewInput, saveCrewCommand, rawInput, idempotencyKey);
}

export async function recordUnavailability(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<UnavailabilityDto>> {
  return companyCommand(
    'recordUnavailability',
    RecordUnavailabilityInput,
    recordUnavailabilityCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function removeUnavailability(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<UnavailabilityDto>> {
  return companyCommand(
    'removeUnavailability',
    RemoveUnavailabilityInput,
    removeUnavailabilityCommand,
    rawInput,
    idempotencyKey,
  );
}
