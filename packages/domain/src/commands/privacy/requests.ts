import {
  AnswerPrivacyRequestInput,
  ChoosePrivacyCopyChatInput,
  ChoosePrivacyItemInput,
  DomainError,
  ErasePrivacyRequestInput,
  LogPrivacyRequestInput,
  newId,
  PrivacyErasedDto,
  PrivacyErasureSchema,
  PrivacyCopyChatAsRead,
  PrivacyCopyChatChosenDto,
  PrivacyExportRequestedDto,
  PrivacyItemChosenDto,
  PrivacyRequestChangedDto,
  PrivacyRequestRefInput,
  PrivacySeenSchema,
  RefusePrivacyRequestInput,
  type PrivacyRequestKind,
  type PrivacyRequestState,
  type PrivacySeen,
  type PrivacySubject,
  type PrivacySubjectKind,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { signedStops } from '../../messaging/stop-signs';
import { istCalendarDate } from '../../numbering/financial-year';
import { transition } from '../../state-machines/define-machine';
import {
  privacyRequestMachine,
  type PrivacyRequestEvent,
  type PrivacyRequestParams,
  type PrivacyRequestRecord,
} from '../../state-machines/machines/privacy-request';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import {
  privacyCopyChatsFrom,
  privacyItemsFrom,
  type PrivacyItemRow,
} from '../../queries/privacy/items';
import { leadHasSeveralPeople } from '../../queries/privacy/privacy';
import { assertEntityInScope } from '../imports/shared';

/**
 * A person's rights requests (DP1, docs/runs/phase7/dp1-privacy-rights.md, BLUEPRINT §7.5): one
 * command per event of the `privacy_request` machine, and the export an access request is
 * answered by. Only the Executive role may hold `privacy.write`, and no agent runs any of them.
 * Audit rows record the kind, the dates and the state; what the person asked stays on the request
 * alone, and what they were told is recorded with the step.
 */

/** The request's fields its audit rows record, besides ids. */
const REQUEST_AUDIT_FIELDS = [
  'requestKind',
  'subjectKind',
  'receivedOn',
  'dueOn',
  'requestState',
  'exportRequestedAt',
] as const;

/**
 * What the audit trail records of a request command's input (review finding 2): the kind, the
 * person's reference, the dates and states, and how long a text is, never what the person asked,
 * what they were told or the reason given, which stay on the case alone.
 */
function refAudit(input: { entityId: number; requestId: string }) {
  return { entityId: input.entityId, requestId: input.requestId };
}

function logAudit(input: {
  entityId: number;
  kind: string;
  subject: { kind: string; id: string };
  receivedOn: string;
  details: string;
}) {
  return {
    entityId: input.entityId,
    kind: input.kind,
    subject: input.subject,
    receivedOn: input.receivedOn,
    detailsLength: input.details.length,
  };
}

/** `due_on`: the day received plus the named default pending legal advice. */
export function privacyRequestDueOn(receivedOn: string): string {
  const day = new Date(`${receivedOn}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + WORKSHOP_DEFAULTS.privacy.requestDueDays);
  return day.toISOString().slice(0, 10);
}

interface RequestRow {
  id: string;
  entityId: number;
  kind: PrivacyRequestKind;
  state: PrivacyRequestState;
  exportFileId: string | null;
  erasedAt: Date | null;
  /** Some of what was asked to be erased waits for an order under way (`erasure_json.waiting`). */
  waiting: boolean;
}

/** The request of the company named, locked for this transaction's step. */
export async function lockPrivacyRequest(
  ctx: CommandContext,
  entityId: number,
  requestId: string,
): Promise<RequestRow> {
  assertEntityInScope(ctx.entityIds, entityId);
  const r = schema.privacyRequests;
  const [row] = await ctx.tx
    .select({
      id: r.id,
      entityId: r.entityId,
      kind: r.kind,
      state: r.state,
      exportFileId: r.exportFileId,
      erasedAt: r.erasedAt,
      waiting: sql<boolean>`jsonb_array_length(coalesce(${r.erasureJson} -> 'waiting', '[]'::jsonb)) > 0`,
    })
    .from(r)
    .where(and(eq(r.id, requestId), eq(r.entityId, entityId)))
    .for('update')
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', 'privacy request not found', {
      reason: 'privacy_request_missing',
    });
  }
  return {
    ...row,
    kind: row.kind as PrivacyRequestKind,
    state: row.state as PrivacyRequestState,
  };
}

function recordOf(row: RequestRow): PrivacyRequestRecord {
  return {
    state: row.state,
    kind: row.kind,
    exportRecorded: row.exportFileId !== null,
    erased: row.erasedAt !== null,
    waiting: row.waiting,
  };
}

function fire(
  ctx: CommandContext,
  record: PrivacyRequestRecord,
  event: PrivacyRequestEvent,
  params: PrivacyRequestParams = {},
): PrivacyRequestState {
  return transition(privacyRequestMachine, record, event, {
    actor: { kind: 'principal', principal: ctx.principal },
    now: ctx.now,
    params,
  }).to;
}

/** Writes the request's step under the caller's row security; the columns are the step's grant. */
async function writeStep(
  ctx: CommandContext,
  row: RequestRow,
  changes: Partial<typeof schema.privacyRequests.$inferInsert>,
): Promise<void> {
  const r = schema.privacyRequests;
  const updated = await ctx.tx
    .update(r)
    .set({ ...changes, updatedBy: ctx.principal.id })
    .where(eq(r.id, row.id))
    .returning({ id: r.id });
  if (updated.length !== 1) {
    throw new DomainError('forbidden', 'privacy request not writable', {
      reason: 'privacy_request_missing',
    });
  }
}

const SUBJECT_MISSING = { reason: 'privacy_subject_missing' } as const;

/**
 * The person exists for the company, as the caller's row security shows them: a lead of the
 * company, a person of a customer the company deals with, or someone on the company's staff.
 */
async function assertSubject(
  ctx: CommandContext,
  entityId: number,
  subject: PrivacySubject,
): Promise<void> {
  let found = false;
  if (subject.kind === 'lead') {
    const o = schema.opportunities;
    const [row] = await ctx.tx
      .select({ id: o.id })
      .from(o)
      .where(and(eq(o.id, subject.id), eq(o.entityId, entityId)))
      .limit(1);
    found = row !== undefined;
  } else if (subject.kind === 'contact') {
    const ac = schema.accountContacts;
    const ae = schema.accountEntities;
    const [row] = await ctx.tx
      .select({ id: ac.contactId })
      .from(ac)
      .innerJoin(ae, and(eq(ae.accountId, ac.accountId), eq(ae.entityId, entityId)))
      .where(eq(ac.contactId, subject.id))
      .limit(1);
    found = row !== undefined;
  } else {
    const e = schema.employees;
    const [row] = await ctx.tx
      .select({ id: e.id })
      .from(e)
      .where(and(eq(e.id, subject.id), eq(e.entityId, entityId)))
      .limit(1);
    found = row !== undefined;
  }
  if (!found) throw new DomainError('not_found', 'the person was not found', SUBJECT_MISSING);
}

/**
 * An erasure names the person who asked. A lead names no one, so on a customer with several people
 * it would take them all; `app.erase_privacy_subject()` refuses it too, for people added since.
 */
async function assertErasureNamesOne(
  ctx: CommandContext,
  entityId: number,
  subject: PrivacySubject,
): Promise<void> {
  if (subject.kind !== 'lead') return;
  if (await leadHasSeveralPeople(ctx.tx, entityId, subject.id)) {
    throw new DomainError('conflict', 'the lead’s customer has several people', {
      reason: 'privacy_lead_several_people',
    });
  }
}

function subjectColumns(subject: PrivacySubject): {
  subjectKind: PrivacySubjectKind;
  opportunityId: string | null;
  contactId: string | null;
  employeeId: string | null;
} {
  return {
    subjectKind: subject.kind,
    opportunityId: subject.kind === 'lead' ? subject.id : null,
    contactId: subject.kind === 'contact' ? subject.id : null,
    employeeId: subject.kind === 'employee' ? subject.id : null,
  };
}

/**
 * `privacy.request.log`: a request as it reached the company, on the day it arrived (never a day
 * still to come in India), due by that day plus the named default pending legal advice.
 */
export const logPrivacyRequest = defineCommand({
  name: 'privacy.request.log',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: LogPrivacyRequestInput,
  output: PrivacyRequestChangedDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  auditInput: logAudit,
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    if (input.receivedOn > istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', 'received on a day still to come', {
        reason: 'privacy_received_in_future',
      });
    }
    await assertSubject(ctx, input.entityId, input.subject);
    if (input.kind === 'erasure') await assertErasureNamesOne(ctx, input.entityId, input.subject);
    const state = fire(
      ctx,
      { state: null, kind: input.kind, exportRecorded: false, erased: false, waiting: false },
      'log',
    );
    const id = newId();
    const dueOn = privacyRequestDueOn(input.receivedOn);
    await ctx.tx.insert(schema.privacyRequests).values({
      id,
      entityId: input.entityId,
      kind: input.kind,
      ...subjectColumns(input.subject),
      details: input.details,
      receivedOn: input.receivedOn,
      dueOn,
      state,
      stateChangedAt: ctx.now,
      createdBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: id,
      entityId: input.entityId,
      after: {
        requestKind: input.kind,
        subjectKind: input.subject.kind,
        receivedOn: input.receivedOn,
        dueOn,
        requestState: state,
      },
    });
    return { id, entityId: input.entityId, state };
  },
});

/** `privacy.request.start`: the Executive takes the request in hand. */
export const startPrivacyRequest = defineCommand({
  name: 'privacy.request.start',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: PrivacyRequestRefInput,
  output: PrivacyRequestChangedDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  auditInput: refAudit,
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    const to = fire(ctx, recordOf(row), 'start');
    await writeStep(ctx, row, { state: to, stateChangedAt: ctx.now, handledBy: ctx.principal.id });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { requestState: row.state },
      after: { requestState: to },
    });
    return { id: row.id, entityId: row.entityId, state: to };
  },
});

/**
 * `privacy.request.answer`: what the person was told and what was done; an access request needs
 * its export built and an erasure request its erasure recorded first.
 */
export const answerPrivacyRequest = defineCommand({
  name: 'privacy.request.answer',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: AnswerPrivacyRequestInput,
  output: PrivacyRequestChangedDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  auditInput: (input) => ({ ...refAudit(input), answerLength: input.answer.length }),
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    const to = fire(ctx, recordOf(row), 'answer', { answer: input.answer });
    await writeStep(ctx, row, {
      state: to,
      stateChangedAt: ctx.now,
      handledBy: ctx.principal.id,
      answer: input.answer,
      closedAt: ctx.now,
    });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { requestState: row.state },
      after: { requestState: to },
    });
    return { id: row.id, entityId: row.entityId, state: to };
  },
});

/** `privacy.request.refuse`: why the request is refused, as the person is told. */
export const refusePrivacyRequest = defineCommand({
  name: 'privacy.request.refuse',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RefusePrivacyRequestInput,
  output: PrivacyRequestChangedDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  auditInput: (input) => ({ ...refAudit(input), reasonLength: input.refusedReason.length }),
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    const to = fire(ctx, recordOf(row), 'refuse', { reason: input.refusedReason });
    await writeStep(ctx, row, {
      state: to,
      stateChangedAt: ctx.now,
      handledBy: ctx.principal.id,
      refusedReason: input.refusedReason,
      closedAt: ctx.now,
    });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { requestState: row.state },
      after: { requestState: to },
    });
    return { id: row.id, entityId: row.entityId, state: to };
  },
});

/** The request is in hand, or the step is refused as the machine refuses a move. */
export function assertInProgress(row: { state: PrivacyRequestState }): void {
  if (row.state !== 'in_progress') {
    throw new DomainError('conflict', 'the request is not in hand', {
      reason: 'privacy_request_not_in_progress',
      state: row.state,
    });
  }
}

/**
 * `privacy.request.export`: an access request in hand asks the worker for an export of the
 * person's records (`privacy.export.requested`), stored as the file the answer names. Asking again
 * (an export that expired) names a new file, and a build of an older one is no longer attached.
 */
export const exportPrivacyRequest = defineCommand({
  name: 'privacy.request.export',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: PrivacyRequestRefInput,
  output: PrivacyExportRequestedDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  auditInput: refAudit,
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    if (row.kind !== 'access') {
      throw new DomainError('conflict', 'only an access request is answered by an export', {
        reason: 'privacy_export_not_access',
      });
    }
    assertInProgress(row);
    const fileId = newId();
    await writeStep(ctx, row, { exportRequestedAt: ctx.now, exportRequestedFileId: fileId });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { exportRequestedAt: ctx.now.toISOString() },
    });
    ctx.emit({
      type: 'privacy.export.requested',
      entityId: row.entityId,
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      payload: { fileId },
    });
    return { id: row.id, entityId: row.entityId, fileId };
  },
});

/**
 * What `app.erase_privacy_subject()` answers: the erasure, and the files it marked deleted with
 * their bytes due, each with the company that holds it.
 */
const ErasureAnswer = z
  .object({
    erased: z.record(z.string(), z.number().int().min(0)),
    kept: z.array(z.unknown()),
    waiting: z.array(z.unknown()),
    files: z.array(z.object({ id: z.uuid(), entityId: z.number().int().min(1) }).strict()),
    /** What the erasure went by; none for the staff. */
    seen: PrivacySeenSchema.optional(),
  })
  .strict();

const ERASED_FILES_PER_EVENT = 200;

/** Whether the erasure went by what its last question showed, whatever the order it was read in. */
function sameSeen(shown: PrivacySeen | null, done: PrivacySeen): boolean {
  if (shown?.version !== done.version) return false;
  const words = (s: PrivacySeen) =>
    s.choices.map((c) => `${c.kind}:${c.recordId}:${c.choice}`).sort();
  return words(shown).join(' ') === words(done).join(' ');
}

/**
 * `privacy.request.item.choose` (docs/runs/phase7/fu-erase-own.md, point 4): one record of a
 * customer several people share, or several of a kind, which nothing shows to be the asker's or
 * another person's, erased with the person or kept. The erasure waits until each has a choice; a choice can change until
 * then. A record of a company the caller does not work in is chosen by someone who does; one that no
 * one who handles a request could open (`PRIVACY_ITEM_CLOSED`) they choose with what is told of it.
 * The audit row names the kind and the choice, never the record's words.
 */
export const choosePrivacyItem = defineCommand({
  name: 'privacy.request.item.choose',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ChoosePrivacyItemInput,
  output: PrivacyItemChosenDto,
  auditFields: ['itemKind', 'itemChoice', 'itemCount'],
  constraintReasons: {
    privacy_item_not_asked: 'privacy_item_missing',
    privacy_item_elsewhere: 'privacy_item_hidden',
    privacy_request_transition_not_allowed: 'privacy_request_transition_not_allowed',
  },
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    if (row.kind !== 'erasure') {
      throw new DomainError('conflict', 'only an erasure request erases', {
        reason: 'privacy_erasure_not_erasure',
      });
    }
    assertInProgress(row);
    if (row.erasedAt !== null && !row.waiting) {
      throw new DomainError('conflict', 'already erased', { reason: 'privacy_already_erased' });
    }
    // Written, then taken back when one of them is not the caller's to open: whose each record of
    // the customer is, is read once.
    const [chosen] = (await ctx.tx.execute(sql`
      with chosen as materialized (
        select * from app.choose_privacy_items(${input.entityId}::smallint, ${input.requestId}::uuid,
          ${input.kind}, ${sql.param(input.recordIds)}::uuid[], ${input.choice}))
      select (select max(c.others_left) from chosen c) as "left",
             (select json_agg(i) from (${privacyItemsFrom(sql`chosen`)}) i) as items`)) as unknown as {
      left: number;
      items: PrivacyItemRow[];
    }[];
    const items = chosen?.items ?? [];
    if (items.some((x) => x.closed === 'elsewhere')) {
      throw new DomainError('forbidden', 'the caller may not open this record', {
        reason: 'privacy_item_hidden',
      });
    }
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: {
        itemKind: input.kind,
        itemChoice: items.length === 1 ? items[0]?.choice : undefined,
      },
      after: { itemKind: input.kind, itemChoice: input.choice, itemCount: items.length },
    });
    return {
      requestId: row.id,
      kind: input.kind,
      recordIds: input.recordIds,
      choice: input.choice,
      left: chosen?.left ?? 0,
    };
  },
});

/**
 * `privacy.request.copy_chat.choose`: whether a chat with no customer, on a number somebody else has
 * too, is the asker's (`app.choose_privacy_copy_chat()`). Only one said to be theirs is in their
 * copy, and a message in it after that asks again; one that came since the page was read (`seen`)
 * refuses the choice. A copy made before keeps what it held.
 */
export const choosePrivacyCopyChat = defineCommand({
  name: 'privacy.request.copy_chat.choose',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ChoosePrivacyCopyChatInput,
  output: PrivacyCopyChatChosenDto,
  auditFields: ['itemKind', 'itemChoice'],
  constraintReasons: {
    privacy_item_not_asked: 'privacy_item_missing',
    privacy_request_transition_not_allowed: 'privacy_request_transition_not_allowed',
  },
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    if (row.kind !== 'access') {
      throw new DomainError('conflict', 'only an access request has a copy', {
        reason: 'privacy_export_not_access',
      });
    }
    assertInProgress(row);
    const [was] = (await ctx.tx.execute(
      privacyCopyChatsFrom(
        sql`app.choose_privacy_copy_chat(${input.entityId}::smallint, ${input.requestId}::uuid,
                                         ${input.threadId}::uuid, ${input.choice})`,
      ),
    )) as unknown as PrivacyItemRow[];
    // Written, then taken back when it is not the caller's to open.
    if (was?.closed !== null) {
      throw new DomainError('forbidden', 'the caller may not open this chat', {
        reason: 'privacy_item_hidden',
      });
    }
    // The choice stands for the chat as it was when it was saved, so a message that came since the
    // page was read takes it back: nobody has read whose that one is.
    const now = { at: new Date(was.at).toISOString() };
    await assertAsRead(ctx, { seen: input.seen, now, dto: PrivacyCopyChatAsRead, by: now });
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { itemKind: 'chat', itemChoice: was.choice ?? undefined },
      after: { itemKind: 'chat', itemChoice: input.choice },
    });
    return { requestId: row.id, threadId: input.threadId, choice: input.choice };
  },
});

/**
 * `privacy.request.erase` (DP1, point 4): an erasure request in hand erases the person's records
 * through `app.erase_privacy_subject()`, the retention job's anonymisation path extended to the
 * person's other records, keeping what a law requires (the tax and financial records, the
 * consents, the audit trail without its personal details, a staff record) and recording on the
 * request what was erased and what was kept with why. Irreversible: the screen asks for its
 * confirmation (`confirm`) and sends what its question showed (`seen`), and the command refuses
 * when that is no longer so (`privacy_erasure_changed`). One audit row records the counts, never a value.
 *
 * Asked for by a lead whose customer has several people, it is refused: the case must name the
 * person. On a customer others share it takes what is shown to be the person's own, and is refused while a
 * record nothing shows whose it is has no choice (`privacy.request.item.choose`). What an order
 * under way stands on waits, and keeps the request in hand: once the order is cancelled, or is one
 * the law keeps, the same command looks at everything of the person again. It erases or keeps what
 * waited, and what was written since, which it asks about like the rest.
 */
export const erasePrivacyRequest = defineCommand({
  name: 'privacy.request.erase',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ErasePrivacyRequestInput,
  output: PrivacyErasedDto,
  auditFields: ['erasedRows', 'keptRecords', 'waitingRecords'],
  constraintReasons: {
    privacy_erasure_choices_missing: 'privacy_erasure_choices_missing',
    privacy_orders_under_way: 'privacy_orders_under_way',
    privacy_lead_several_people: 'privacy_lead_several_people',
    privacy_message_on_its_way: 'privacy_message_on_its_way',
    privacy_stop_unsigned: 'privacy_stop_unsigned',
  },
  auditInput: (input) => ({ ...refAudit(input), confirm: input.confirm }),
  // A digest: about one in a thousand holds twelve digits that pass for an Aadhaar number, and
  // masked it would equal the page's never again, so that case could not be erased.
  unmaskedFields: ['seen.version'],
  async handler(ctx, input) {
    const row = await lockPrivacyRequest(ctx, input.entityId, input.requestId);
    if (row.kind !== 'erasure') {
      throw new DomainError('conflict', 'only an erasure request erases', {
        reason: 'privacy_erasure_not_erasure',
      });
    }
    assertInProgress(row);
    if (row.erasedAt !== null && !row.waiting) {
      throw new DomainError('conflict', 'already erased', { reason: 'privacy_already_erased' });
    }
    // The signs of the person's numbers that stopped WhatsApp messages. One that stopped since has
    // none: the definer then erases nothing (`privacy_stop_unsigned`), and the person asks again.
    const stops = await ctx.tx.execute(
      sql`select row_id, e164
            from app.privacy_subject_stops(${input.entityId}::smallint, ${input.requestId}::uuid)`,
    );
    const rows = (await ctx.tx.execute(
      sql`select app.erase_privacy_subject(${input.entityId}::smallint, ${input.requestId}::uuid,
                                           ${signedStops(stops)}::jsonb) as erasure`,
    )) as unknown as { erasure: unknown }[];
    const answered = ErasureAnswer.parse(rows[0]?.erasure);
    // Told by the definer under its locks: a choice changed, or a record came or went, since the
    // question was read. Refusing takes the whole erasure back. The staff's records are all kept,
    // so nothing was asked about them.
    ctx.heldToPage?.();
    if (answered.seen !== undefined && !sameSeen(input.seen, answered.seen)) {
      throw new DomainError('conflict', 'what the question showed has changed', {
        reason: 'privacy_erasure_changed',
      });
    }
    const erasure = PrivacyErasureSchema.parse({
      erased: answered.erased,
      kept: answered.kept,
      waiting: answered.waiting,
    });
    const erasedRows = Object.values(erasure.erased).reduce((sum, n) => sum + n, 0);
    // The files the erasure marked deleted lose their bytes in the worker, each in its own
    // company (`privacy.files.erased`), a delivery of at most 200 files each; the hourly files
    // sweep takes any the store refused.
    for (let at = 0; at < answered.files.length; at += ERASED_FILES_PER_EVENT) {
      ctx.emit({
        type: 'privacy.files.erased',
        entityId: row.entityId,
        aggregateType: 'privacy_request',
        aggregateId: row.id,
        payload: { files: answered.files.slice(at, at + ERASED_FILES_PER_EVENT) },
      });
    }
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: row.id,
      entityId: row.entityId,
      after: {
        erasedRows,
        keptRecords: erasure.kept.length,
        waitingRecords: erasure.waiting.length,
      },
    });
    return { id: row.id, entityId: row.entityId, erasure };
  },
});
