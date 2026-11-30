import {
  AGENT_PRINCIPAL_IDS,
  HELP_FEEDBACK_MAX_LENGTH,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FeedbackSubmittedDto,
  type NoticeBatchDto,
  type Principal,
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
import { runCommand } from '../../src/command/run-command';
import { submitFeedback } from '../../src/commands/help/submit-feedback';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listNotices } from '../../src/queries/notifications/notices';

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
    runCommand(command, { context, audit, outbox }, input),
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
      (m) => m<{ after: Record<string, unknown>; actor: string }[]>`
        select after_json as after, actor_principal_id as actor from audit_logs
         where command = 'help.feedback.submit' and outcome = 'ok' and aggregate_id = ${id}`,
    );
    expect(audited).toEqual({
      after: { helpScreen: 'leads', characters: 39 },
      actor: caller.id,
    });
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
