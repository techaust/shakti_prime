import {
  answerSyncFailure,
  newId,
  PROJECT_ENDED_VISIT_REASONS,
  SYNC_REFUSALS,
  syncAnswerRule,
  syncRefusal,
  SyncPushResponse,
  type SyncCommandName,
  type SyncCommandResult,
  type SyncRefusalReason,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { memoryFileStore, memoryKeyValue, memoryLogger } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fieldFixture,
  uploadFromPhone,
  type FieldFixture,
  type FieldJob,
} from './support/field-fixture';
import {
  FieldPhone,
  fieldKeys,
  fieldMobileDeps,
  fieldSyncDeps,
  signInPhone,
  type FieldKeys,
} from './support/field-phone';

// Each refusal that the field app can be given of a claim, a check-in, a signature, a visit and a
// survey, drawn from the real push on Postgres, is the one the contracts' list says it is
// (`SYNC_REFUSALS`). The office of the app's own tests refuses by that list too, and the app has a
// sentence for each: here is where the list is held to what the office does. Company 2.

const E = 2;
const keyValue = memoryKeyValue();
const logger = memoryLogger();
const store = memoryFileStore('memory');
const NAMES = ['refusals engineer', 'refusals colleague', 'refusals newcomer'];
let field: FieldKeys;
let fx: FieldFixture;
let me: FieldPhone;
let colleague: FieldPhone;
/** Someone HR has not added yet: no staff record. */
let newcomer: FieldPhone;
let mine: FieldJob;
let theirs: FieldJob;

async function phoneOf(name: string): Promise<FieldPhone> {
  const { userId } = await fx.person('field_engineer', name);
  return new FieldPhone(
    await signInPhone(field, { userId, roleKey: 'field_engineer', entityIds: [E] }),
    () => fieldSyncDeps(field, keyValue, logger),
  );
}

beforeAll(async () => {
  field = await fieldKeys();
  fx = await fieldFixture('01990000-0000-7000-8000-0000ef', E);
  [me, colleague, newcomer] = [
    await phoneOf('refusals engineer'),
    await phoneOf('refusals colleague'),
    await phoneOf('refusals newcomer'),
  ];
  await asMigrator((m) => m`delete from employees where user_id = ${newcomer.phone.userId}`);
  mine = await fx.job({ assignees: [me.phone.userId], steps: ['survey', 'handover'] });
  theirs = await fx.job({
    assignees: [colleague.phone.userId],
    steps: ['survey', 'handover'],
  });
});

afterAll(async () => {
  const people = [me, colleague, newcomer].map((p) => p.phone.userId);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from attendance_events where created_by = any(${people}::uuid[])`;
      await tx`delete from expense_lines where created_by = any(${people}::uuid[])`;
      await tx`delete from expense_claims where created_by = any(${people}::uuid[])`;
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name = any(${NAMES}))`;
    }),
  );
  await fx.remove();
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
});

const upload = (
  purpose: 'attendance_selfie' | 'expense_receipt' | 'signature' | 'survey_photo',
  by = me,
) =>
  uploadFromPhone(
    by.phone,
    {
      principal: () => Promise.resolve(undefined),
      mobile: fieldMobileDeps(field, keyValue, logger),
      keyValue,
      options: () => ({}),
      env: field.env as NodeJS.ProcessEnv,
    },
    store,
    { entityId: E, purpose },
  );
/** The same photo once the office has cleared it, as nothing named it for 60 days. */
async function cleared(purpose: Parameters<typeof upload>[0]): Promise<string> {
  const id = await upload(purpose);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update files set status = 'rejected',
                 scan_result = coalesce(scan_result, '{}'::jsonb) || '{"rejectReason": "file_unused"}'
               where id = ${id}`;
    }),
  );
  return id;
}

async function send(
  name: SyncCommandName,
  id: string,
  input: Record<string, unknown>,
  by = me,
): Promise<SyncCommandResult> {
  by.record(name, id, input, new Date());
  const [command] = by.outbox.splice(0);
  if (command === undefined) throw new Error('nothing recorded');
  const { status, body } = await by.pushBatch([command], crypto.randomUUID());
  if (status !== 200) throw new Error(`push answered ${String(status)}: ${JSON.stringify(body)}`);
  const [result] = SyncPushResponse.parse(body).results;
  if (result === undefined) throw new Error('no answer');
  return result;
}
/** The setting up of a case: a command that must be taken. */
async function take(...args: Parameters<typeof send>): Promise<string> {
  const result = await send(...args);
  if (result.status !== 'applied') throw new Error(`${args[0]}: ${JSON.stringify(result)}`);
  return args[1];
}

const spend = (over: Record<string, unknown> = {}) => ({
  id: newId(),
  category: 'fuel',
  spentOn: '2026-11-20',
  amount: '240.00',
  description: 'Fuel to the site',
  receiptFileId: null,
  projectId: null,
  ...over,
});
const claim = (id: string, lines: unknown[] = [spend()]) => ({ id, entityId: E, lines });
const CREATE = 'finance.expense.claim.create';
const UPDATE = 'finance.expense.claim.update';
const SUBMIT = 'finance.expense.claim.submit';
const newClaim = async (lines?: unknown[], by = me) => {
  const id = newId();
  return take(CREATE, id, claim(id, lines), by);
};
const TO_COME = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const checkIn = async (id: string, over: Record<string, unknown> = {}) => ({
  id,
  entityId: E,
  type: 'office_in',
  at: new Date().toISOString(),
  selfieFileId: over.selfieFileId ?? (await upload('attendance_selfie')),
  ...over,
});
const sign = async (job: FieldJob, over: Record<string, unknown> = {}) => ({
  entityId: E,
  projectId: job.id,
  signatureId: newId(),
  fileId: over.fileId ?? (await upload('signature')),
  signerName: 'Customer at the site',
  ...over,
});
const SIGN = 'projects.handover.sign';
const survey = (job: FieldJob, over: Record<string, unknown> = {}) => ({
  entityId: E,
  projectId: job.id,
  surveyId: newId(),
  ...over,
});
const done = (slotId: string) => ({ entityId: E, slotId, note: null });

/** The refusal, and whether the office's record of it is still the person's to read. */
interface Case {
  refused: () => Promise<SyncCommandResult>;
  readable?: true;
}
type Cases<N extends SyncCommandName> = Record<
  // The office clears a photo between the command's look at it and its write: a race, which
  // `packages/domain/tests/commands/unnamed-files.test.ts` holds.
  Exclude<SyncRefusalReason<N>, 'file_unused'>,
  Case
>;

const newId1 = <T>(work: (id: string) => Promise<T>) => work(newId());

/** What every claim that names a spend is refused for; `known` is a claim the office has. */
const claimCases = (name: typeof CREATE | typeof UPDATE) => {
  const update = name === UPDATE;
  const refusedOf = (lines: () => Promise<unknown[]>): Case => ({
    refused: async () => {
      const id = update ? await newClaim() : newId();
      return send(name, id, claim(id, await lines()));
    },
    ...(update ? { readable: true } : {}),
  });
  return {
    own_employee_missing: { refused: () => newId1((id) => send(name, id, claim(id), newcomer)) },
    record_id_taken: {
      refused: async () => {
        const id = await newClaim(undefined, colleague);
        return update
          ? // The claim is the person's own, and one of its spends has a colleague's id.
            newClaim().then(async (own) => {
              const [line] = await asMigrator(
                (m) => m<{ id: string }[]>`select id from expense_lines where claim_id = ${id}`,
              );
              return send(name, own, claim(own, [spend({ id: line?.id })]));
            })
          : send(name, id, claim(id));
      },
      ...(update ? { readable: true as const } : {}),
    },
    expense_day_to_come: refusedOf(() => Promise.resolve([spend({ spentOn: TO_COME })])),
    expense_receipt_missing: refusedOf(async () => [
      spend({ receiptFileId: await cleared('expense_receipt') }),
    ]),
    expense_receipt_used: refusedOf(async () => {
      const receiptFileId = await upload('expense_receipt');
      await newClaim([spend({ receiptFileId })]);
      return [spend({ receiptFileId })];
    }),
    expense_project_missing: refusedOf(() => Promise.resolve([spend({ projectId: theirs.id })])),
  } satisfies Record<string, Case>;
};

/** A claim that is sent for approval. */
async function sentClaim(): Promise<string> {
  const id = await newClaim([spend({ receiptFileId: await upload('expense_receipt') })]);
  return take(SUBMIT, id, { id, entityId: E });
}

/** The same claim with another spend, as another phone or the website left it. */
const OTHER = { lines: [spend({ description: 'Something else' })] };

const CASES: { [N in SyncCommandName]?: Cases<N> } = {
  [CREATE]: {
    ...claimCases(CREATE),
    expense_claim_lines_differ: {
      refused: async () => {
        const id = await newClaim();
        return send(CREATE, id, claim(id));
      },
      readable: true,
    },
  },
  [UPDATE]: {
    ...claimCases(UPDATE),
    changed_since_read: {
      refused: async () => {
        const id = await newClaim();
        return send(UPDATE, id, { ...claim(id), seen: OTHER });
      },
      readable: true,
    },
    expense_claim_missing: { refused: () => newId1((id) => send(UPDATE, id, claim(id))) },
    expense_claim_not_draft: {
      refused: async () => {
        const id = await sentClaim();
        return send(UPDATE, id, claim(id));
      },
      readable: true,
    },
  },
  [SUBMIT]: {
    own_employee_missing: {
      refused: () => newId1((id) => send(SUBMIT, id, { id, entityId: E }, newcomer)),
    },
    expense_claim_missing: {
      refused: () => newId1((id) => send(SUBMIT, id, { id, entityId: E })),
    },
    changed_since_read: {
      refused: async () => {
        const id = await newClaim();
        return send(SUBMIT, id, { id, entityId: E, seen: OTHER });
      },
      readable: true,
    },
    expense_receipts_missing: {
      refused: async () => {
        const id = await newClaim();
        return send(SUBMIT, id, { id, entityId: E });
      },
      readable: true,
    },
    expense_claim_transition_not_allowed: {
      refused: async () => {
        const id = await sentClaim();
        return send(SUBMIT, id, { id, entityId: E });
      },
      readable: true,
    },
  },
  'hr.attendance.check_in': {
    own_employee_missing: {
      refused: () =>
        newId1(async (id) => send('hr.attendance.check_in', id, await checkIn(id), newcomer)),
    },
    record_id_taken: {
      refused: async () => {
        const id = newId();
        const selfieFileId = await upload('attendance_selfie', colleague);
        await take('hr.attendance.check_in', id, await checkIn(id, { selfieFileId }), colleague);
        return send('hr.attendance.check_in', id, await checkIn(id));
      },
    },
    attendance_selfie_missing: {
      refused: () =>
        newId1(async (id) =>
          send(
            'hr.attendance.check_in',
            id,
            await checkIn(id, { selfieFileId: await cleared('attendance_selfie') }),
          ),
        ),
    },
    attendance_selfie_used: {
      refused: async () => {
        const [first, second] = [newId(), newId()];
        const selfieFileId = await upload('attendance_selfie');
        await take('hr.attendance.check_in', first, await checkIn(first, { selfieFileId }));
        return send('hr.attendance.check_in', second, await checkIn(second, { selfieFileId }));
      },
    },
    attendance_not_checked_in: {
      refused: () =>
        newId1(async (id) =>
          send(
            'hr.attendance.check_in',
            id,
            await checkIn(id, { type: 'site_out', projectId: theirs.id }),
          ),
        ),
    },
    attendance_visit_missing: {
      refused: () =>
        newId1(async (id) =>
          send(
            'hr.attendance.check_in',
            id,
            await checkIn(id, { type: 'site_in', projectId: theirs.id, siteId: theirs.siteId }),
          ),
        ),
    },
  },
  [SIGN]: {
    project_missing: {
      refused: async () => send(SIGN, theirs.steps.handover ?? '', await sign(theirs)),
    },
    signature_file: {
      refused: async () =>
        send(
          SIGN,
          mine.steps.handover ?? '',
          await sign(mine, { fileId: await cleared('signature') }),
        ),
      readable: true,
    },
    signature_no_handover_step: {
      refused: async () => {
        const job = await fx.job({ assignees: [me.phone.userId], steps: ['survey'] });
        return send(SIGN, job.steps.survey ?? '', await sign(job));
      },
      readable: true,
    },
    signature_project_not_active: {
      refused: async () => {
        const job = await fx.job({
          assignees: [me.phone.userId],
          steps: ['handover'],
          state: 'on_hold',
        });
        return send(SIGN, job.steps.handover ?? '', await sign(job));
      },
      readable: true,
    },
    record_id_taken: {
      refused: async () => {
        const signatureId = newId();
        const fileId = await upload('signature', colleague);
        const step = theirs.steps.handover ?? '';
        await take(SIGN, step, await sign(theirs, { signatureId, fileId }), colleague);
        return send(SIGN, mine.steps.handover ?? '', await sign(mine, { signatureId }));
      },
      readable: true,
    },
  },
  'projects.slot.done': {
    slot_missing: {
      refused: async () => {
        const slot = await fx.visit(theirs, 'survey', colleague.phone.userId, 'confirmed', -1);
        return send('projects.slot.done', slot, done(slot));
      },
    },
    slot_ended_with_project: {
      refused: async () => {
        const slot = await fx.visit(mine, 'survey', me.phone.userId, 'confirmed', 6);
        await asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local session_replication_role = replica`;
            await tx`update schedule_slots set state = 'cancelled',
                       cancel_reason = ${PROJECT_ENDED_VISIT_REASONS.cancelled} where id = ${slot}`;
          }),
        );
        return send('projects.slot.done', slot, done(slot));
      },
    },
    slot_not_started: {
      refused: async () => {
        const slot = await fx.visit(mine, 'survey', me.phone.userId, 'confirmed', 5);
        return send('projects.slot.done', slot, done(slot));
      },
      readable: true,
    },
    schedule_slot_transition_not_allowed: {
      refused: async () => {
        const slot = await fx.visit(mine, 'handover', me.phone.userId, 'confirmed', -1);
        await take('projects.slot.done', slot, done(slot));
        return send('projects.slot.done', slot, done(slot));
      },
      readable: true,
    },
  },
  'projects.survey.photo.remove': {
    project_missing: {
      refused: () =>
        newId1((id) => send('projects.survey.photo.remove', id, survey(theirs, { photoId: id }))),
    },
    survey_missing: {
      refused: () =>
        newId1((id) => send('projects.survey.photo.remove', id, survey(mine, { photoId: id }))),
    },
    survey_photo_missing: {
      refused: async () => {
        const job = await fx.job({ assignees: [me.phone.userId], steps: ['survey'] });
        await fx.survey(job, me.phone.userId);
        return newId1((id) =>
          send('projects.survey.photo.remove', id, survey(job, { photoId: id })),
        );
      },
    },
    survey_project_not_active: {
      refused: async () => {
        const job = await fx.job({
          assignees: [me.phone.userId],
          steps: ['survey'],
          state: 'on_hold',
        });
        return newId1((id) =>
          send('projects.survey.photo.remove', id, survey(job, { photoId: id })),
        );
      },
    },
    survey_transition_not_allowed: {
      refused: async () => {
        const job = await fx.job({ assignees: [me.phone.userId], steps: ['survey'] });
        const id = await fx.survey(job, me.phone.userId);
        await asMigrator(
          (m) => m`update surveys set state = 'submitted', submitted_at = now(),
                     submitted_by = ${me.phone.userId} where id = ${id}`,
        );
        return newId1((photoId) =>
          send('projects.survey.photo.remove', photoId, survey(job, { photoId })),
        );
      },
    },
  },
};

describe.each(Object.entries(CASES) as [SyncCommandName, Record<string, Case>][])(
  'what the office answers to %s',
  (name, cases) => {
    it('has a case for each refusal of the list', () => {
      const listed = Object.keys(SYNC_REFUSALS[name].reasons).filter((r) => r !== 'file_unused');
      expect(Object.keys(cases).sort()).toEqual(listed.sort());
    });

    it.each(Object.entries(cases))('refused for %s', async (reason, { refused, readable }) => {
      const answered = await refused();
      const refusal = syncRefusal(name, reason);
      if (refusal === undefined) throw new Error('not on the list');
      const answer = answerSyncFailure(
        { code: refusal.code, reason },
        syncAnswerRule(name),
        // Of a claim, a draft: what it answers of one already sent has a case below.
        readable === true ? { state: 'draft' } : null,
      );
      expect(answered).toMatchObject(
        answer.status === 'conflict'
          ? {
              status: 'conflict',
              reason: answer.reason,
              ...(answer.fields && { fields: answer.fields }),
            }
          : { status: 'rejected', error: { code: answer.code, reason: answer.reason } },
      );
      // One of its own is told with its reason, whether or not the office has its record.
      if (refusal.own === true) expect(answer).toMatchObject({ status: 'rejected', reason });
      if (answered.status === 'conflict') expect(answered.server !== null).toBe(readable === true);
    });
  },
);

it('sets no other version beside a claim that is already sent for approval', async () => {
  const id = await sentClaim();
  for (const [name, input] of [
    [CREATE, claim(id)],
    [UPDATE, { ...claim(id), seen: OTHER }],
    [SUBMIT, { id, entityId: E, seen: OTHER }],
  ] as const) {
    expect(await send(name, id, input)).toMatchObject({
      status: 'conflict',
      reason: 'state_changed',
      server: { state: 'submitted' },
    });
  }
});
