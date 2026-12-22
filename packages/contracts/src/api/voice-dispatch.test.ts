import { describe, expect, it } from 'vitest';
import { VoiceDispatchMetadata } from './voice';

// The dispatch the BOS hands the voice worker, read across one release of VC1 (the run file's
// review, L6): a worker deployed before its BOS still reads the older BOS's dispatch, which has no
// Command settings and no offered types, so Ask and Teach keep working until the BOS follows.

/** A token of the BOS's shape (ES256); its signature is never checked here. */
const part = (json: unknown) => Buffer.from(JSON.stringify(json)).toString('base64url');
const TOKEN = `${part({ alg: 'ES256', typ: 'JWT' })}.${part({ aud: 'shakti-voice' })}.c2ln`;

/** A dispatch as the BOS sent it before VC1. */
const OLDER = {
  sessionId: '01a00000-0000-7000-8000-000000000001',
  apiBase: 'https://bos.shakti.test/api/v1',
  bosToken: { token: TOKEN, expiresAt: '2026-12-02T10:05:00.000Z' },
  mode: 'ask',
  consentRecording: false,
  notAfter: '2026-12-02T10:15:00.000Z',
  limits: { minutesRemainingToday: 30, paiseRemainingToday: 20_000, maxSessionMinutes: 15 },
  model: {
    model: 'claude-sonnet-5-5',
    effort: 'low',
    thinking: 'between_tools',
    maxTokens: 400,
    draftMaxTokens: 16_000,
    prices: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    paisePerUsd: 10_400,
    speechPaisePerMinute: 50,
  },
};

describe('VoiceDispatchMetadata across one release', () => {
  it('reads an older dispatch, with no types offered and no Command settings', () => {
    const read = VoiceDispatchMetadata.parse(OLDER);
    expect(read.commandTypes).toEqual([]);
    expect(read.model.command).toBeUndefined();
    expect(read.mode).toBe('ask');
  });

  it('reads the dispatch of this release as sent', () => {
    const read = VoiceDispatchMetadata.parse({
      ...OLDER,
      mode: 'command',
      model: { ...OLDER.model, command: { maxTokens: 600, historyTurns: 6 } },
      commandTypes: ['crm.task.create'],
    });
    expect(read.commandTypes).toEqual(['crm.task.create']);
    expect(read.model.command).toEqual({ maxTokens: 600, historyTurns: 6 });
  });

  it('still refuses a key it does not know', () => {
    expect(VoiceDispatchMetadata.safeParse({ ...OLDER, extra: true }).success).toBe(false);
    expect(
      VoiceDispatchMetadata.safeParse({ ...OLDER, model: { ...OLDER.model, extra: 1 } }).success,
    ).toBe(false);
  });
});
