import {
  DomainError,
  ErrorEnvelope,
  newId,
  type Principal,
  type VoiceCommandProposalDto,
  type VoiceCommandRequest,
} from '@shakti/contracts';
import { memoryKeyValue } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { VOICE_COMMAND_CAP, voiceCommandRoute, type CommandRouteDeps } from './command';

// VC1's route on fakes: `voice.command.propose` needs the database and is tested in
// packages/domain; here the route's own checks, the turn's key and the answer's shape.

const voice: Principal = {
  id: newId(),
  kind: 'voice_session',
  voiceSessionId: newId(),
  roleKey: 'executive',
  entityIds: [1],
  permissions: [{ key: 'voice.use', scope: 'all' }],
};

const SPOKEN: VoiceCommandRequest = {
  actionType: 'crm.task.create',
  lead: 'Ramesh Patel',
  person: 'self',
  kind: 'callback',
  date: '2097-03-10',
  time: '10:00',
};

function deps(over: Partial<CommandRouteDeps> = {}) {
  const calls: { principal: Principal; input: VoiceCommandRequest; key: string }[] = [];
  const answer: VoiceCommandProposalDto = { outcome: 'filed', groupId: newId(), choices: 2 };
  const made: CommandRouteDeps = {
    voicePrincipal: (token) =>
      Promise.resolve(token === 'good.voice.token' ? { principal: voice } : undefined),
    propose: (principal, input, meta) => {
      calls.push({ principal, input, key: meta.idempotencyKey });
      return Promise.resolve(answer);
    },
    keyValue: memoryKeyValue(),
    ...over,
  };
  return { deps: made, calls, answer };
}

function post(
  body: unknown,
  headers: Record<string, string> = {
    authorization: 'Bearer good.voice.token',
    'idempotency-key': newId(),
  },
): Request {
  return new Request('https://bos.shakti.test/api/v1/voice/command', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function code(response: Response) {
  return ErrorEnvelope.parse(await response.json()).error;
}

describe('POST /api/v1/voice/command', () => {
  it('files the spoken form as the voice principal, with the turn’s key, and answers no name', async () => {
    const { deps: d, calls, answer } = deps();
    const key = newId();
    const response = await voiceCommandRoute(
      post(SPOKEN, { authorization: 'Bearer good.voice.token', 'idempotency-key': key }),
      d,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(answer);
    expect(calls).toEqual([{ principal: voice, input: SPOKEN, key }]);
  });

  it('refuses no token, a token of no live session, and a call without the turn’s key', async () => {
    const { deps: d, calls } = deps();
    expect((await voiceCommandRoute(post(SPOKEN, { 'idempotency-key': newId() }), d)).status).toBe(
      401,
    );
    const stranger = post(SPOKEN, {
      authorization: 'Bearer other.voice.token',
      'idempotency-key': newId(),
    });
    expect((await voiceCommandRoute(stranger, d)).status).toBe(401);
    const unkeyed = post(SPOKEN, { authorization: 'Bearer good.voice.token' });
    expect((await voiceCommandRoute(unkeyed, d)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('answers 415 to a body that does not say it is JSON, and files nothing (ASVS 13.1.5)', async () => {
    const { deps: d, calls } = deps();
    const response = await voiceCommandRoute(
      post(SPOKEN, {
        authorization: 'Bearer good.voice.token',
        'idempotency-key': newId(),
        'content-type': 'text/plain',
      }),
      d,
    );
    expect(response.status).toBe(415);
    expect(await code(response)).toMatchObject({ details: { reason: 'content_type_not_json' } });
    expect(calls).toEqual([]);
  });

  it('refuses a form the contract does not take: an id, an amount, another script, another type', async () => {
    const { deps: d, calls } = deps();
    for (const body of [
      { ...SPOKEN, opportunityId: newId() },
      { ...SPOKEN, amount: 5000 },
      { ...SPOKEN, lead: 'रमेश' },
      { actionType: 'sales.discount.give', lead: 'Ramesh', person: 'self' },
    ]) {
      const response = await voiceCommandRoute(post(body), d);
      expect(response.status).toBe(400);
      expect((await code(response)).code).toBe('validation_failed');
    }
    expect(calls).toEqual([]);
  });

  it('answers a refusal with its reason, and stops a burst at the cap', async () => {
    const { deps: d } = deps({
      propose: () =>
        Promise.reject(
          new DomainError('forbidden', 'not held', { reason: 'voice_command_not_allowed' }),
        ),
    });
    const refused = await voiceCommandRoute(post(SPOKEN), d);
    expect(refused.status).toBe(403);
    expect(await code(refused)).toMatchObject({
      code: 'forbidden',
      details: { reason: 'voice_command_not_allowed' },
    });
    const { deps: capped } = deps();
    for (let i = 0; i < VOICE_COMMAND_CAP.max; i += 1)
      await voiceCommandRoute(post(SPOKEN), capped);
    const over = await voiceCommandRoute(post(SPOKEN), capped);
    expect(over.status).toBe(429);
  });
});
