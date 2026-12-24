import { newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readPressOutcome } from '../../src/queries/press-outcome';

afterAll(closeDb);

const lead = () => ({
  entityId: 1,
  pipelineKey: 'farmer_pumps',
  contact: { name: `Press test ${testTag(8)}`, phone: testPhone() },
  account: { type: 'farm' },
});
let caller: Principal;
beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_cc', [1, 2]);
});
const ask = (key: string, who = caller, entityIds: number[] = [1]) =>
  withRequestContext(who, { entityIds }, (ctx) => readPressOutcome(ctx, { key }));

describe('what became of a press whose answer never arrived', () => {
  it('was saved, with the very answer that was lost', async () => {
    const key = newId();
    const answer = await executeCommand(caller, { entityIds: [1] }, createLead, lead(), {
      idempotencyKey: key,
    });
    expect(await ask(key)).toEqual({ state: 'saved', answer });
  });

  it('is none of a key nobody used, of one that was refused, and of another person’s', async () => {
    expect(await ask(newId())).toEqual({ state: 'none' });
    const refused = newId();
    await expect(
      executeCommand(
        caller,
        { entityIds: [1] },
        createLead,
        { ...lead(), pipelineKey: 'no_such_pipeline' },
        { idempotencyKey: refused },
      ),
    ).rejects.toThrow();
    expect(await ask(refused)).toEqual({ state: 'none' });
    const theirs = newId();
    const other = await createTestPrincipal('tele_caller_cc', [1]);
    await executeCommand(other, { entityIds: [1] }, createLead, lead(), { idempotencyKey: theirs });
    expect(await ask(theirs)).toEqual({ state: 'none' });
  });

  it('is running while its transaction is open, which is never told as not saved', async () => {
    const key = newId();
    let release!: () => void;
    let started!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const isOpen = new Promise<void>((resolve) => (started = resolve));
    const running = withRequestContext(caller, { entityIds: [1] }, async (context) => {
      const answer = await runCommand(
        createLead,
        { context, audit, outbox, idempotencyKey: key },
        lead(),
      );
      started();
      await released;
      return answer;
    });
    await isOpen;
    try {
      expect(await ask(key)).toEqual({ state: 'running' });
    } finally {
      release();
    }
    expect(await ask(key)).toEqual({ state: 'saved', answer: await running });
  });

  it('is not told to someone who may no longer run it, or lost its company', async () => {
    const key = newId();
    await executeCommand(caller, { entityIds: [1] }, createLead, lead(), { idempotencyKey: key });
    await expect(ask(key, { ...caller, permissions: [] })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(ask(key, caller, [2])).rejects.toMatchObject({ code: 'forbidden' });
    await expect(ask(key, await createTestVoicePrincipal('executive', [1]))).rejects.toMatchObject({
      details: { reason: 'people_only' },
    });
  });
});
