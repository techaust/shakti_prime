import {
  AGENT_PRINCIPAL_IDS,
  HELP_FEEDBACK_MAX_LENGTH,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FeedbackSubmittedDto,
  type FileDto,
  type GuideRequestedDto,
  type NoticeBatchDto,
  type Principal,
  type RetireRenderedFilesDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { recordRenderedFile } from '../../src/commands/files/record-rendered';
import { retireRenderedFiles } from '../../src/commands/files/retire-rendered';
import { requestGuide } from '../../src/commands/help/request-guide';
import { submitFeedback } from '../../src/commands/help/submit-feedback';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { uploadKey } from '../../src/files/limits';
import { guideFileIds } from '../../src/help/guide-file';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { sha256Hex } from '../../src/ports/file-store';
import { listNotices } from '../../src/queries/notifications/notices';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { storeHolding } from '../fixtures/stored-bytes';

// HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4): any signed-in person sends
// feedback about a screen from its help panel; it is audited without its words, and the notify
// worker tells the company's Executives, who alone read it in their notification centre. Company 3
// holds this file's rows; the suites never clean feedback, so each check reads its own ids.

afterAll(closeDb);

const E = 3;
const written: string[] = [];

let caller: Principal;
let exec: Principal;
let gm: Principal;
const workers = () => principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

function run<T = unknown>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, fileStore: storeHolding(input) }, input),
  ) as Promise<T>;
}

async function send(
  by: Principal,
  text = 'The filters are hard to find on a phone',
): Promise<string> {
  const { id } = await run<FeedbackSubmittedDto>(by, submitFeedback, {
    entityId: E,
    screen: 'leads',
    text,
  });
  written.push(id);
  return id;
}

beforeAll(async () => {
  const c = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }], {
    name: 'Asha Caller',
  });
  const x = await createTestUser([{ entityId: E, roleKey: 'executive' }], { name: 'Esha Exec' });
  const g = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
  caller = principalFor('tele_caller_cc', [E], { id: c.id });
  exec = principalFor('executive', [E], { id: x.id });
  gm = principalFor('general_manager', [E], { id: g.id });
});

afterAll(async () => {
  if (written.length > 0) {
    await asMigrator((m) => m`delete from help_feedback where id in ${m(written)}`);
  }
});

describe('help.feedback.submit', () => {
  it('is refused to an agent and to someone without profile.write', async () => {
    const agent = principalFor('agent:concierge', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
    });
    const input = { entityId: E, screen: 'leads', text: 'A note' };
    await expect(run(agent, submitFeedback, input)).rejects.toMatchObject({ code: 'forbidden' });
    const bare = { ...caller, permissions: [] };
    await expect(run(bare, submitFeedback, input)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is refused for a company outside the request', async () => {
    await expect(
      run(caller, submitFeedback, { entityId: 4, screen: 'leads', text: 'A note' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses empty or overlong words and a screen that is not a menu code', async () => {
    for (const input of [
      { entityId: E, screen: 'leads', text: '   ' },
      { entityId: E, screen: 'leads', text: 'x'.repeat(HELP_FEEDBACK_MAX_LENGTH + 1) },
      { entityId: E, screen: '/leads', text: 'A note' },
    ]) {
      await expect(run(caller, submitFeedback, input)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });

  it('keeps the feedback as the person, audits it without its words and announces it', async () => {
    const id = await send(caller, '  The filters are hard to find on a phone  ');
    const [row] = await asMigrator(
      (m) => m<{ entity_id: number; author_id: string; screen: string; body: string }[]>`
        select entity_id, author_id, screen, body from help_feedback where id = ${id}`,
    );
    expect(row).toEqual({
      entity_id: E,
      author_id: caller.id,
      screen: 'leads',
      body: 'The filters are hard to find on a phone',
    });
    const [audited] = await asMigrator(
      (m) => m<
        {
          after: Record<string, unknown>;
          input: Record<string, unknown>;
          actor: string;
          row: string;
        }[]
      >`
        select after_json as after, input_json as input, actor_principal_id as actor,
               to_jsonb(a)::text as row
          from audit_logs a
         where command = 'help.feedback.submit' and outcome = 'ok' and aggregate_id = ${id}`,
    );
    expect(audited).toMatchObject({
      after: { helpScreen: 'leads', characters: 39 },
      input: { entityId: E, screen: 'leads', characters: 39 },
      actor: caller.id,
    });
    // Not one word of the feedback anywhere in the audit row, input included (review finding 1).
    for (const word of ['filters', 'hard', 'phone']) expect(audited?.row).not.toContain(word);
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${id}`,
    );
    expect(events).toEqual([
      {
        type: 'help.feedback.submitted',
        payload_json: { screen: 'leads', authorId: caller.id, v: 1 },
      },
    ]);
    for (const word of ['filters', 'hard', 'phone']) {
      expect(JSON.stringify(events)).not.toContain(word);
    }
  });

  it('takes at most the daily limit from one person, refused with its reason and audited without words', async () => {
    const u = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const busy = principalFor('tele_caller_cc', [E], { id: u.id });
    for (let i = 0; i < WORKSHOP_DEFAULTS.help.feedbackPerDay; i += 1) {
      await send(busy, `Note number ${String(i)}`);
    }
    const requestId = newId();
    await expect(
      executeCommand(busy, { entityIds: [E], requestId }, submitFeedback, {
        entityId: E,
        screen: 'leads',
        text: 'One more unwanted remark',
      }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'feedback_daily_limit' } });
    const [refused] = await asMigrator(
      (m) => m<{ row: string; outcome: string }[]>`
        select to_jsonb(a)::text as row, outcome from audit_logs a
         where command = 'help.feedback.submit' and request_id = ${requestId}`,
    );
    expect(refused?.outcome).not.toBe('ok');
    expect(refused?.row).not.toContain('unwanted');
    // Another person's own limit is untouched.
    await send(caller, 'Still room for this one');
  });
});

describe('help.guide.request', () => {
  /** An edition of this run's own, so a file an earlier run printed is never found. */
  const anEdition = () => sha256Hex(new TextEncoder().encode(newId()));
  const ask = (by: Principal, edition: string, entityId = E, bucket = 'local') =>
    run<GuideRequestedDto>(by, requestGuide, { entityId, edition, bucket });

  const askedFor = (fileId: string) =>
    asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${fileId}`,
    );

  /** Records the guide's file as the render worker does once it is printed. */
  const print = (fileId: string, entityId = E, documentVersion = 1, bucket = 'local') =>
    run<FileDto>(
      principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
      recordRenderedFile,
      {
        entityId,
        fileId,
        purpose: 'role_guide',
        bucket,
        key: uploadKey(entityId, 'role_guide', fileId, 'application/pdf'),
        name: 'Guide for tele-callers.pdf',
        size: 2048,
        sha256: 'd'.repeat(64),
        documentVersion,
      },
    );
  const retire = (keepFileId: string, documentVersion = 1) =>
    run<RetireRenderedFilesDto>(workers(), retireRenderedFiles, {
      entityId: E,
      purpose: 'role_guide',
      keepFileId,
      documentVersion,
    });
  const statusOf = async (id: string) => {
    const [row] = await asMigrator(
      (m) => m<{ status: string }[]>`select status from files where id = ${id}`,
    );
    return row?.status;
  };

  it("asks the render worker for the guide of the caller's own role, as a file the panel waits for", async () => {
    const edition = anEdition();
    const asked = await ask(caller, edition);
    expect(asked).toEqual({
      fileId: guideFileIds(E, 'tele-caller', edition)[0],
      guide: 'tele-caller',
    });
    expect(await askedFor(asked.fileId)).toEqual([
      {
        type: 'print.document.requested',
        payload_json: { documentType: 'role_guide', documentId: asked.fileId, version: 1, v: 1 },
      },
    ]);
    // Another role's guide, and the same guide in another company, are files of their own.
    const executives = await ask(exec, edition);
    expect(executives.guide).toBe('executive');
    const other = await createTestUser([{ entityId: 4, roleKey: 'tele_caller_cc' }]);
    const elsewhere = await ask(principalFor('tele_caller_cc', [4], { id: other.id }), edition, 4);
    expect(new Set([asked.fileId, executives.fileId, elsewhere.fileId]).size).toBe(3);
  });

  it('hands back an unchanged guide printed before, asking for nothing', async () => {
    const edition = anEdition();
    const { fileId } = await ask(caller, edition);
    await print(fileId);
    const colleague = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const again = await ask(principalFor('tele_caller_cc', [E], { id: colleague.id }), edition);
    expect(again).toEqual({ fileId, guide: 'tele-caller' });
    expect(await askedFor(fileId)).toHaveLength(1);
    // A changed guide is another file.
    expect((await ask(caller, anEdition())).fileId).not.toBe(fileId);
  });

  it('asks for the same file while it is being printed, and after its print was given up', async () => {
    const edition = anEdition();
    const { fileId } = await ask(caller, edition);
    const events = async () => (await askedFor(fileId)).length;
    expect(await events()).toBe(1);
    // The worker has written the row and not yet stored the page, or died there.
    await run(workers(), recordRenderedFile, {
      entityId: E,
      fileId,
      purpose: 'role_guide',
      bucket: 'local',
      key: uploadKey(E, 'role_guide', fileId, 'application/pdf'),
      name: 'Guide for tele-callers.pdf',
      size: 2048,
      sha256: 'd'.repeat(64),
      documentVersion: 1,
      awaitingBytes: true,
    });
    const second = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    expect(
      await ask(principalFor('tele_caller_cc', [E], { id: second.id }), edition),
    ).toMatchObject({ fileId });
    expect(await events()).toBe(2);
    // A day later the sweep has refused the row: the edition's few ids are not used up by it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'files.process:entity', true)`;
        await tx`update files set status = 'rejected',
                        scan_result = '{"rejectReason": "file_upload_abandoned"}'::jsonb
                  where id = ${fileId}`;
      }),
    );
    expect(await ask(caller, edition)).toMatchObject({ fileId });
    expect(await events()).toBe(3);
  });

  it('prints a guide again when the file printed before is in another store, where none opens it', async () => {
    const edition = anEdition();
    const ids = guideFileIds(E, 'tele-caller', edition);
    const { fileId } = await ask(caller, edition);
    await print(fileId);
    // The environment's bucket changed (a restored database, a new bucket): the next id is asked
    // for, printed, and from then on handed back.
    const moved = await ask(caller, edition, E, 'local-2');
    expect(moved.fileId).toBe(ids[1]);
    expect(await askedFor(moved.fileId)).toHaveLength(1);
    await print(moved.fileId, E, 1, 'local-2');
    expect((await ask(caller, edition, E, 'local-2')).fileId).toBe(ids[1]);
    expect(await askedFor(moved.fileId)).toHaveLength(1);
    // A third store finds neither, and the first still finds its own.
    expect((await ask(caller, edition, E, 'local-3')).fileId).toBe(ids[2]);
    expect((await ask(caller, edition)).fileId).toBe(fileId);
  });

  it('gives two people asking at the same moment one file, recorded once', async () => {
    const edition = anEdition();
    const colleague = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const people = [caller, principalFor('tele_caller_cc', [E], { id: colleague.id })];
    // Neither transaction commits until both have asked, so neither can see the other.
    let asked = 0;
    let bothAsked: () => void = () => undefined;
    const both = new Promise<void>((resolve) => {
      bothAsked = resolve;
    });
    const answers = await Promise.all(
      people.map((person) =>
        asPrincipal(person, async (context) => {
          const answer = await runCommand(
            requestGuide,
            { context, audit, outbox },
            { entityId: E, edition, bucket: 'local' },
          );
          asked += 1;
          if (asked === people.length) bothAsked();
          await both;
          return answer;
        }),
      ),
    );
    const [fileId] = answers.map((answer) => answer.fileId);
    expect(fileId).toBeDefined();
    expect(answers.map((answer) => answer.fileId)).toEqual([fileId, fileId]);

    // Their two jobs record it at the same moment too: one row, one audit row, one answer.
    const recorded = await Promise.all([print(fileId ?? ''), print(fileId ?? '')]);
    expect(recorded.map((file) => file.id)).toEqual([fileId, fileId]);
    const [audited] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where command = 'files.document.record' and aggregate_id = ${fileId ?? ''}
           and after_json ->> 'fileStatus' = 'ready'`,
    );
    expect(audited?.n).toBe(1);
  });

  it('retires a guide’s earlier editions alone, and prints one that comes back afresh', async () => {
    const [first, second] = [anEdition(), anEdition()];
    const before = await ask(caller, first);
    await print(before.fileId);
    const executives = await ask(exec, first);
    await print(executives.fileId, E, 7);
    const after = await ask(caller, second);
    await print(after.fileId);

    const { keys } = await retire(after.fileId);
    expect(keys).toContain(uploadKey(E, 'role_guide', before.fileId, 'application/pdf'));
    expect(await statusOf(before.fileId)).toBe('rejected');
    expect(await statusOf(after.fileId)).toBe('ready');
    expect(await statusOf(executives.fileId)).toBe('ready');
    expect(await retire(after.fileId)).toEqual({ retired: 0, keys: [] });

    // The first edition again (a release taken back): its file is gone, so a new one is asked for.
    const back = await ask(caller, first);
    expect(back.fileId).toBe(guideFileIds(E, 'tele-caller', first)[1]);
    expect(await askedFor(back.fileId)).toHaveLength(1);
    await print(back.fileId);
    expect((await retire(back.fileId)).retired).toBe(1);
    expect((await ask(caller, first)).fileId).toBe(back.fileId);
  });

  it('retires nothing for a guide of another version, or with no version named', async () => {
    const { fileId } = await ask(caller, anEdition());
    await print(fileId);
    await expect(retire(fileId, 7)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      run(workers(), retireRenderedFiles, {
        entityId: E,
        purpose: 'role_guide',
        keepFileId: fileId,
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('is refused to a role with no guide, to an agent and for a company outside the request', async () => {
    const hr = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
    await expect(
      ask(principalFor('hr_admin', [E], { id: hr.id }), anEdition()),
    ).rejects.toMatchObject({ code: 'not_found' });
    const agent = principalFor('agent:concierge', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
    });
    await expect(ask(agent, anEdition())).rejects.toMatchObject({ code: 'forbidden' });
    await expect(ask(caller, anEdition(), 4)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the feedback notice (feedback_received)', () => {
  const notify = (feedbackId: string) =>
    run<NoticeBatchDto>(workers(), notifyEvent, {
      event: 'help.feedback.submitted',
      entityId: E,
      eventId: newId(),
      feedbackId,
    });

  it('reaches the Executives only, once, and shows them the words, the screen and who sent it', async () => {
    const id = await send(caller);
    const batch = await notify(id);
    const told = batch.notices.map((n) => n.userId);
    expect(told).toContain(exec.id);
    expect(told).not.toContain(gm.id);
    expect(told).not.toContain(caller.id);
    expect(batch.notices.every((n) => n.type === 'feedback_received')).toBe(true);
    // A repeated delivery tells nobody again.
    expect((await notify(id)).notices.filter((n) => n.subjectId === id)).toEqual([]);

    const page = await asPrincipal(exec, (ctx) => listNotices(ctx, { limit: 50 }));
    const notice = page.items.find((n) => n.subjectId === id);
    expect(notice).toMatchObject({
      type: 'feedback_received',
      subjectType: 'feedback',
      feedback: {
        screen: 'leads',
        text: 'The filters are hard to find on a phone',
        from: 'Asha Caller',
      },
    });
    const gmPage = await asPrincipal(gm, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(gmPage.items.find((n) => n.subjectId === id)).toBeUndefined();
  });
});
