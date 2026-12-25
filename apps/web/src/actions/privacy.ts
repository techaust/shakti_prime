'use server';

import {
  AnswerPrivacyRequestInput,
  ChoosePrivacyCopyChatInput,
  ChoosePrivacyItemInput,
  ErasePrivacyRequestInput,
  FindPrivacySubjectsInput,
  GetPrivacyContactInput,
  GetIncidentPhoneInput,
  GetPrivacyIncidentInput,
  GetPrivacyRequestInput,
  ListPrivacyIncidentsInput,
  ListPrivacyItemsInput,
  PrivacyLeftOutInput,
  ListPrivacyRequestsInput,
  LogPrivacyRequestInput,
  NotePrivacyIncidentInput,
  NotifyPrivacyIncidentInput,
  PrivacyRequestRefInput,
  RecordPrivacyIncidentInput,
  RefusePrivacyRequestInput,
  SetPrivacyContactInput,
  type PrivacyContactDto,
  type PrivacyErasedDto,
  type PrivacyExportRequestedDto,
  type IncidentPhoneDto,
  type PrivacyIncidentChangedDto,
  type PrivacyIncidentDto,
  type PrivacyIncidentPageDto,
  type PrivacyCopyChatChosenDto,
  type PrivacyItemChosenDto,
  type PrivacyItemsDto,
  type PrivacyLeftOutDto,
  type PrivacyRequestChangedDto,
  type PrivacyRequestDto,
  type PrivacyRequestPageDto,
  type PrivacySubjectMatchesDto,
} from '@shakti/contracts';
import {
  answerPrivacyRequest as answerCommand,
  choosePrivacyCopyChat as chooseCopyChatCommand,
  choosePrivacyItem as chooseCommand,
  closePrivacyIncident as closeIncidentCommand,
  erasePrivacyRequest as eraseCommand,
  executeCommand,
  executeQuery,
  exportPrivacyRequest as exportCommand,
  findPrivacySubjects as findSubjectsQuery,
  getPrivacyContact as getContactQuery,
  getIncidentPhone as getIncidentPhoneQuery,
  getPrivacyIncident as getIncidentQuery,
  getPrivacyRequest as getRequestQuery,
  listPrivacyIncidents as listIncidentsQuery,
  listPrivacyItems as listItemsQuery,
  listPrivacyLeftOut as listLeftOutQuery,
  listPrivacyRequests as listRequestsQuery,
  logPrivacyRequest as logCommand,
  notePrivacyIncident as noteIncidentCommand,
  notifyPrivacyIncident as notifyIncidentCommand,
  recordPrivacyIncident as recordIncidentCommand,
  refusePrivacyRequest as refuseCommand,
  setPrivacyContact as setContactCommand,
  startPrivacyRequest as startCommand,
  type AnyCommand,
} from '@shakti/domain';
import { forgetGrievanceContacts } from '../privacy/grievance-contacts';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for Admin › Privacy (DP1): parse → a request narrowed to the
// case's company → command or query → DTO. The commands and queries check privacy.write and
// privacy.read themselves.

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

/** Log a case as it reached the company. */
export async function logPrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyRequestChangedDto>> {
  return companyCommand(
    'logPrivacyRequest',
    LogPrivacyRequestInput,
    logCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Take a case in hand. */
export async function startPrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyRequestChangedDto>> {
  return companyCommand(
    'startPrivacyRequest',
    PrivacyRequestRefInput,
    startCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Answer a case with what the person was told. */
export async function answerPrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyRequestChangedDto>> {
  return companyCommand(
    'answerPrivacyRequest',
    AnswerPrivacyRequestInput,
    answerCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Refuse a case with the reason the person is told. */
export async function refusePrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyRequestChangedDto>> {
  return companyCommand(
    'refusePrivacyRequest',
    RefusePrivacyRequestInput,
    refuseCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Ask for the copy of the person's records an access case is answered with. */
export async function exportPrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyExportRequestedDto>> {
  return companyCommand(
    'exportPrivacyRequest',
    PrivacyRequestRefInput,
    exportCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Erase the person's records, once confirmed on screen. */
export async function erasePrivacyRequest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyErasedDto>> {
  return companyCommand(
    'erasePrivacyRequest',
    ErasePrivacyRequestInput,
    eraseCommand,
    rawInput,
    idempotencyKey,
  );
}

/**
 * Erase or keep one record nothing shows to be the person's or somebody else's. The customer is
 * shared across the companies, so the record may be another company's: the caller chooses in every
 * company they work in, as they may open what is there.
 */
export async function choosePrivacyItem(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyItemChosenDto>> {
  return toResult('choosePrivacyItem', async () => {
    const principal = await signedIn();
    const input = parseInput(ChoosePrivacyItemInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: principal.entityIds, requestId: meta.requestId },
      chooseCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Whether a chat with no customer is the person's, for the copy of an access case. */
export async function choosePrivacyCopyChat(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyCopyChatChosenDto>> {
  return companyCommand(
    'choosePrivacyCopyChat',
    ChoosePrivacyCopyChatInput,
    chooseCopyChatCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Record a privacy incident as it was found. */
export async function recordPrivacyIncident(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyIncidentChangedDto>> {
  return companyCommand(
    'recordPrivacyIncident',
    RecordPrivacyIncidentInput,
    recordIncidentCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Record when the Board, or the people affected, were told. */
export async function notifyPrivacyIncident(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyIncidentChangedDto>> {
  return companyCommand(
    'notifyPrivacyIncident',
    NotifyPrivacyIncidentInput,
    notifyIncidentCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Add a step of the response to an incident. */
export async function notePrivacyIncident(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyIncidentChangedDto>> {
  return companyCommand(
    'notePrivacyIncident',
    NotePrivacyIncidentInput,
    noteIncidentCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Close an incident with its last step. */
export async function closePrivacyIncident(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyIncidentChangedDto>> {
  return companyCommand(
    'closePrivacyIncident',
    NotePrivacyIncidentInput,
    closeIncidentCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Set or change the company's grievance contact; the public pages read it again at once. */
export async function setPrivacyContact(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrivacyContactDto>> {
  const result = await companyCommand<PrivacyContactDto>(
    'setPrivacyContact',
    SetPrivacyContactInput,
    setContactCommand,
    rawInput,
    idempotencyKey,
  );
  if (result.ok) forgetGrievanceContacts();
  return result;
}

/** A company's cases, open or all. */
export async function listPrivacyRequests(
  rawInput: unknown,
): Promise<ActionResult<PrivacyRequestPageDto>> {
  return toResult('listPrivacyRequests', async () => {
    const principal = await signedIn();
    const input = parseInput(ListPrivacyRequestsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listRequestsQuery(context, input),
      { name: 'listPrivacyRequests' },
    );
  });
}

/** One case's page. */
export async function getPrivacyRequest(
  rawInput: unknown,
): Promise<ActionResult<PrivacyRequestDto>> {
  return toResult('getPrivacyRequest', async () => {
    const principal = await signedIn();
    const input = parseInput(GetPrivacyRequestInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getRequestQuery(context, input),
      { name: 'getPrivacyRequest' },
    );
  });
}

/** The records an erasure case asks about, in every company the caller works in. */
export async function listPrivacyItems(rawInput: unknown): Promise<ActionResult<PrivacyItemsDto>> {
  return toResult('listPrivacyItems', async () => {
    const principal = await signedIn();
    const input = parseInput(ListPrivacyItemsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => listItemsQuery(context, input),
      { name: 'listPrivacyItems' },
    );
  });
}

/** The chats an access case's copy leaves out until somebody says whose they are. */
export async function listPrivacyLeftOut(
  rawInput: unknown,
): Promise<ActionResult<PrivacyLeftOutDto>> {
  return toResult('listPrivacyLeftOut', async () => {
    const principal = await signedIn();
    const input = parseInput(PrivacyLeftOutInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listLeftOutQuery(context, input),
      { name: 'listPrivacyLeftOut' },
    );
  });
}

/** The people a new case can be about. */
export async function findPrivacySubjects(
  rawInput: unknown,
): Promise<ActionResult<PrivacySubjectMatchesDto>> {
  return toResult('findPrivacySubjects', async () => {
    const principal = await signedIn();
    const input = parseInput(FindPrivacySubjectsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => findSubjectsQuery(context, input),
      { name: 'findPrivacySubjects' },
    );
  });
}

/** A company's incidents. */
export async function listPrivacyIncidents(
  rawInput: unknown,
): Promise<ActionResult<PrivacyIncidentPageDto>> {
  return toResult('listPrivacyIncidents', async () => {
    const principal = await signedIn();
    const input = parseInput(ListPrivacyIncidentsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listIncidentsQuery(context, input),
      { name: 'listPrivacyIncidents' },
    );
  });
}

/** What the office knows of a lost phone, for the incident about to be recorded for it. */
export async function getIncidentPhone(rawInput: unknown): Promise<ActionResult<IncidentPhoneDto>> {
  return toResult('getIncidentPhone', async () => {
    const principal = await signedIn();
    const input = parseInput(GetIncidentPhoneInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => getIncidentPhoneQuery(context, input),
      { name: 'getIncidentPhone' },
    );
  });
}

/** One incident's page. */
export async function getPrivacyIncident(
  rawInput: unknown,
): Promise<ActionResult<PrivacyIncidentDto>> {
  return toResult('getPrivacyIncident', async () => {
    const principal = await signedIn();
    const input = parseInput(GetPrivacyIncidentInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getIncidentQuery(context, input),
      { name: 'getPrivacyIncident' },
    );
  });
}

/** The company's grievance contact, or null while it is not set. */
export async function getPrivacyContact(
  rawInput: unknown,
): Promise<ActionResult<PrivacyContactDto | null>> {
  return toResult('getPrivacyContact', async () => {
    const principal = await signedIn();
    const input = parseInput(GetPrivacyContactInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getContactQuery(context, input),
      { name: 'getPrivacyContact' },
    );
  });
}
