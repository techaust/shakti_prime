import { newId, VOICE_STOP_FLAG, type Principal, type VoiceStopDto } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
} from '@shakti/db/testing';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/command/execute';
import { startVoiceSession } from '../../src/commands/voice/sessions';
import { setVoiceStop } from '../../src/commands/voice/stop';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { readAgentSpend } from '../../src/queries/agents/spend';
import { readVoiceStopped, readVoiceStoppedAt } from '../../src/queries/voice/stop';

// Talk to Shakti's stop switch and its spend (docs/runs/phase7/fu-voice-fallbacks.md): an Executive
// stops every new talk in the group, audited; a start is refused while it is on, whatever the
// screen showed; and what talks cost stands beside the assistants' spend, for whoever reads that.
// The switch is the whole group's, so each test puts it back; the suites run one file at a time.

const GROUP = [1, 2, 3, 4];

afterEach(() => asMigrator((m) => m`delete from feature_flags where key = ${VOICE_STOP_FLAG}`));
afterAll(closeDb);

const stop = (
  who: Principal,
  stopped: boolean,
  entityIds: readonly number[] = GROUP,
  requestId = newId(),
): Promise<VoiceStopDto> =>
  executeCommand(who, { entityIds, requestId }, setVoiceStop, { stopped });

const start = (who: Principal, requestId = newId()) =>
  executeCommand(who, { entityIds: [1], requestId }, startVoiceSession, {
    mode: 'ask',
    consentRecording: false,
  });

const audited = (requestId: string) =>
  asMigrator(
    (m) => m`select command, outcome, error_code, entity_id, before_json, after_json
               from audit_logs where request_id = ${requestId} order by created_at`,
  );

describe('voice.stop.set', () => {
  it('is an Executive’s alone: denied to a General Manager and to a talk', async () => {
    const gm = await createTestPrincipal('general_manager', GROUP);
    await expect(stop(gm, true)).rejects.toMatchObject({ code: 'forbidden' });
    const talk = await createTestVoicePrincipal('executive', GROUP);
    await expect(stop(talk, true)).rejects.toMatchObject({ code: 'forbidden' });
    const exec = await createTestPrincipal('executive', [1]);
    await expect(start(exec)).resolves.toMatchObject({ mode: 'ask' });
  });

  it('needs a request for every company, as a setting of the whole group', async () => {
    const exec = await createTestPrincipal('executive', GROUP);
    await expect(stop(exec, true, [1])).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'agents_need_all_companies' },
    });
    expect(await asPrincipal(exec, readVoiceStopped)).toBe(false);
  });

  it('stops every new talk until it lets them start again, each change audited once', async () => {
    const exec = await createTestPrincipal('executive', GROUP);
    const running = await start(exec);
    const stopping = newId();
    expect(await stop(exec, true, GROUP, stopping)).toMatchObject({ stopped: true });
    expect(await asPrincipal(exec, readVoiceStopped)).toBe(true);
    // Since when, for Is everything working?.
    const since = await asPrincipal(exec, readVoiceStoppedAt);
    expect(Math.abs(Date.now() - Date.parse(since ?? ''))).toBeLessThan(60_000);
    expect([...(await audited(stopping))]).toEqual([
      {
        command: 'voice.stop.set',
        outcome: 'ok',
        error_code: null,
        entity_id: null,
        before_json: { voiceStopped: false },
        after_json: { voiceStopped: true },
      },
    ]);

    // Refused to everyone, the Executive who set it included, and written down as refused.
    const gm = await createTestPrincipal('general_manager', [1]);
    for (const who of [exec, gm]) {
      const refused = newId();
      await expect(start(who, refused)).rejects.toMatchObject({
        code: 'forbidden',
        details: { reason: 'voice_stopped' },
      });
      expect(await audited(refused)).toMatchObject([
        { command: 'voice.session.start', outcome: 'denied', error_code: 'forbidden' },
      ]);
    }
    // The talk under way goes on to its own limit.
    const [talk] = await asMigrator(
      (m) => m`select ended_at from voice_sessions where id = ${running.sessionId}`,
    );
    expect(talk?.ended_at).toBeNull();

    expect(await stop(exec, false)).toMatchObject({ stopped: false });
    await expect(start(gm)).resolves.toMatchObject({ mode: 'ask' });
  });
});

describe('voice spend beside the assistants’ spend', () => {
  it('adds a talk’s cost of today, outside the agents’ totals, for the agent controls alone', async () => {
    const gm = await createTestPrincipal('general_manager', GROUP);
    const before = await asPrincipal(gm, (ctx) => readAgentSpend(ctx));
    const settings = await asPrincipal(gm, (ctx) => loadAgentSettings(ctx));
    expect(settings.voice).toEqual({ ...before.voice, stopped: false });

    const speaker = await createTestPrincipal('executive', [1]);
    const { sessionId } = await start(speaker);
    await asMigrator((m) => m`update voice_sessions set cost_paise = 1234 where id = ${sessionId}`);
    const after = await asPrincipal(gm, (ctx) => readAgentSpend(ctx));
    const paise = (rupees: string) => Math.round(Number(rupees) * 100);
    expect(paise(after.voice.today) - paise(before.voice.today)).toBe(1234);
    expect(paise(after.voice.monthToDate) - paise(before.voice.monthToDate)).toBe(1234);
    expect(after.voice.talksToday - before.voice.talksToday).toBe(1);
    expect(after.voice.talksMonthToDate - before.voice.talksMonthToDate).toBe(1);
    expect(after.today).toBe(before.today);

    // At one company, only that company's own talks.
    const other = await asPrincipal({ ...gm, entityIds: [4] }, (ctx) => loadAgentSettings(ctx));
    const own = await asPrincipal({ ...gm, entityIds: [1] }, (ctx) => loadAgentSettings(ctx));
    expect(paise(own.voice.today)).toBeGreaterThanOrEqual(1234);
    expect(other.voice.talksToday).toBeLessThan(after.voice.talksToday);

    // Without the controls, nothing: the person who talked included, unless they hold one.
    const accounts = await createTestPrincipal('accounts', [1]);
    expect((await asPrincipal(accounts, (ctx) => readAgentSpend(ctx))).voice).toEqual({
      today: '0.00',
      monthToDate: '0.00',
      talksToday: 0,
      talksMonthToDate: 0,
    });
  });
});
