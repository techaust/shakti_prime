// The timing line of executeCommand and executeQuery, with the request context, the audit sink
// and the outbox sink replaced by in-memory ones, so no database is needed. The commands' own
// behaviour on real Postgres is covered by the security suite under tests/.
import { DomainError, newId, type Principal } from '@shakti/contracts';
import type * as DbModule from '@shakti/db';
import type { RequestContext, RequestOptions, RequestScope } from '@shakti/db';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type * as AuditSinkModule from '../audit/sink';
import type * as OutboxSinkModule from '../outbox/sink';
import { memoryKeyValue } from '../ports/key-value';
import { memoryLogger } from '../ports/logger';
import { defineCommand } from './define-command';
import { executeCommand, executeQuery } from './execute';
import { allowTestCommand, commands, getCommand, isRegistered } from './registry';
import type { Clock } from './timing';

const audited = vi.hoisted(() => ({ rows: [] as unknown[], contexts: [] as unknown[] }));

vi.mock('@shakti/db', async (importOriginal) => ({
  ...(await importOriginal<typeof DbModule>()),
  withRequestContext: <T>(
    principal: Principal,
    scope: RequestScope,
    fn: (context: RequestContext) => Promise<T>,
    options: RequestOptions = {},
  ): Promise<T> => {
    // The options each call opened its context with, in order.
    audited.contexts.push(options);
    return fn({
      principal,
      entityIds: scope.entityIds ?? principal.entityIds,
      requestId: scope.requestId ?? 'generated',
      tx: undefined as unknown as RequestContext['tx'],
    });
  },
}));

vi.mock('../audit/sink', async (importOriginal) => ({
  ...(await importOriginal<typeof AuditSinkModule>()),
  databaseAuditSink: {
    write: (_tx: unknown, records: readonly unknown[]) => {
      audited.rows.push(...records);
      return Promise.resolve();
    },
  },
}));

vi.mock('../outbox/sink', async (importOriginal) => ({
  ...(await importOriginal<typeof OutboxSinkModule>()),
  databaseOutboxSink: { write: () => Promise.resolve() },
}));

function principal(overrides: Partial<Principal> = {}): Principal {
  return {
    id: newId(),
    kind: 'user',
    roleKey: 'general_manager',
    entityIds: [1],
    permissions: [{ key: 'crm.lead.read', scope: 'entity' }],
    ...overrides,
  };
}

function fakeClock(...readings: number[]): Clock {
  let i = 0;
  return () => readings[Math.min(i++, readings.length - 1)] ?? 0;
}

const echo = defineCommand({
  name: 'test.echo',
  permission: 'crm.lead.read',
  auditFields: [],
  input: z.object({ phone: z.string() }).strict(),
  output: z.object({ ok: z.boolean() }).strict(),
  handler: () => Promise.resolve({ ok: true }),
});
allowTestCommand(echo);

describe('executeCommand and the registry (audit ARCH-1)', () => {
  it('refuses a command that is not in the registry before it opens a context', async () => {
    audited.contexts.length = 0;
    const stray = defineCommand({
      name: 'test.stray',
      permission: 'crm.lead.read',
      auditFields: [],
      input: z.object({}).strict(),
      output: z.object({}).strict(),
      handler: () => Promise.resolve({}),
    });
    await expect(executeCommand(principal(), {}, stray, {})).rejects.toMatchObject({
      code: 'internal',
      details: { command: 'test.stray' },
    });
    expect(audited.contexts).toEqual([]);
  });

  it('refuses a command defined under the name of a registered one', async () => {
    audited.contexts.length = 0;
    const impostor = defineCommand({
      name: 'crm.lead.create',
      permission: 'crm.lead.read',
      auditFields: [],
      input: z.object({}).strict(),
      output: z.object({}).strict(),
      handler: () => Promise.resolve({}),
    });
    await expect(executeCommand(principal(), {}, impostor, {})).rejects.toMatchObject({
      code: 'internal',
      details: { command: 'crm.lead.create' },
    });
    expect(audited.contexts).toEqual([]);
  });
});

describe('the registry and its commands are frozen (audit ARCH-1)', () => {
  it('refuses a command added to or replaced in the registry, and a handler swapped in', () => {
    const writable = commands as Record<string, unknown>;
    expect(() => {
      writable['test.added'] = echo;
    }).toThrow(TypeError);
    expect(() => {
      writable['crm.lead.create'] = echo;
    }).toThrow(TypeError);
    expect(() => {
      (commands['crm.lead.create'] as { handler: unknown }).handler = () => undefined;
    }).toThrow(TypeError);
    expect(() => {
      (echo as { permission: string }).permission = 'admin.users.write';
    }).toThrow(TypeError);
    expect(isRegistered(echo)).toBe(true);
    expect(commands['crm.lead.create']).toBe(getCommand('crm.lead.create'));
  });
});

describe('executeCommand timing', () => {
  it('logs the command, outcome, duration and request id, and nothing from the input', async () => {
    const logger = memoryLogger();
    await expect(
      executeCommand(
        principal(),
        { requestId: 'req-ok' },
        echo,
        { phone: '+919812345678' },
        { drawnFor: undefined, logger, clock: fakeClock(10, 27.5) },
      ),
    ).resolves.toEqual({ ok: true });
    expect(logger.entries).toEqual([
      {
        level: 'info',
        event: 'command.completed',
        fields: { name: 'test.echo', outcome: 'ok', durationMs: 17.5, requestId: 'req-ok' },
      },
    ]);
    expect(JSON.stringify(logger.entries)).not.toContain('9812345678');
  });

  it('a refused call logs denied at warn when it was slow, after its refusal row is written', async () => {
    const logger = memoryLogger();
    const before = audited.rows.length;
    await expect(
      executeCommand(
        principal({ permissions: [] }),
        { requestId: 'req-denied' },
        echo,
        { phone: '+919812345678' },
        { drawnFor: undefined, logger, clock: fakeClock(0, 512) },
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(audited.rows.length).toBe(before + 1);
    expect(logger.entries).toEqual([
      {
        level: 'warn',
        event: 'command.completed',
        fields: {
          name: 'test.echo',
          outcome: 'denied',
          errorCode: 'forbidden',
          durationMs: 512,
          requestId: 'req-denied',
        },
      },
    ]);
  });

  it('input that does not parse is logged as failed, with a request id made for the call', async () => {
    const logger = memoryLogger();
    await expect(
      executeCommand(
        principal(),
        {},
        echo,
        { phone: 42 },
        { drawnFor: undefined, logger, clock: fakeClock(0, 1) },
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    const [entry] = logger.entries;
    expect(entry?.fields).toMatchObject({
      name: 'test.echo',
      outcome: 'failed',
      errorCode: 'validation_failed',
    });
    expect(entry?.fields.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('executeQuery timing', () => {
  it('logs the name it is given, and the request id the context ran with', async () => {
    const logger = memoryLogger();
    let seen: string | undefined;
    const answer = await executeQuery(
      principal(),
      {},
      (context) => {
        seen = context.requestId;
        return Promise.resolve(3);
      },
      { name: 'listLeads', logger, clock: fakeClock(0, 4.04) },
    );
    expect(answer).toBe(3);
    expect(logger.entries).toEqual([
      {
        level: 'info',
        event: 'query.completed',
        fields: { name: 'listLeads', outcome: 'ok', durationMs: 4, requestId: seen },
      },
    ]);
  });

  it("falls back to the function's own name, then to anonymous", async () => {
    const logger = memoryLogger();
    const clock = fakeClock(0);
    function listEntitiesQuery(): Promise<number> {
      return Promise.resolve(1);
    }
    await executeQuery(principal(), { requestId: 'r' }, listEntitiesQuery, { logger, clock });
    await executeQuery(principal(), { requestId: 'r' }, () => Promise.resolve(2), {
      logger,
      clock,
    });
    expect(logger.entries.map((e) => e.fields.name)).toEqual(['listEntitiesQuery', 'anonymous']);
  });

  it('a failed query is logged and its error passed on', async () => {
    const logger = memoryLogger();
    await expect(
      executeQuery(principal(), { requestId: 'r' }, () => Promise.reject(new Error('lost')), {
        name: 'searchLeads',
        logger,
        clock: fakeClock(0, 301),
      }),
    ).rejects.toThrow('lost');
    expect(logger.entries).toEqual([
      {
        level: 'warn',
        event: 'query.completed',
        fields: {
          name: 'searchLeads',
          outcome: 'failed',
          errorCode: 'internal',
          durationMs: 301,
          requestId: 'r',
        },
      },
    ]);
  });

  it('opens a read-only context for a query, and a read-write one for a command', async () => {
    audited.contexts.length = 0;
    await executeQuery(principal(), { requestId: 'r' }, () => Promise.resolve(1), {
      name: 'listLeads',
      logger: memoryLogger(),
      clock: fakeClock(0),
      pool: 'app_user',
    });
    await executeQuery(principal(), { requestId: 'q' }, () => Promise.resolve(1), {
      name: 'listLeads',
      logger: memoryLogger(),
      clock: fakeClock(0),
      pool: 'reader',
    });
    await executeCommand(
      principal(),
      { requestId: 'c' },
      echo,
      { phone: '1' },
      { drawnFor: undefined, logger: memoryLogger(), clock: fakeClock(0) },
    );
    // A query reads on the reader pool when asked (or when DATABASE_URL_READER is set), else on
    // app_user; both are read-only.
    expect(audited.contexts).toEqual([
      { readOnly: true, reader: false },
      { readOnly: true, reader: true },
      {},
    ]);
  });

  it('picks the reader pool by itself only when DATABASE_URL_READER is set', async () => {
    const read = () =>
      executeQuery(principal(), { requestId: 'p' }, () => Promise.resolve(1), {
        name: 'listLeads',
        logger: memoryLogger(),
        clock: fakeClock(0),
      });
    try {
      audited.contexts.length = 0;
      vi.stubEnv('DATABASE_URL_READER', 'postgres://app_reader@localhost:5432/postgres');
      await read();
      vi.stubEnv('DATABASE_URL_READER', '');
      await read();
      expect(audited.contexts).toEqual([
        { readOnly: true, reader: true },
        { readOnly: true, reader: false },
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('a page drawn for another person', () => {
  const run = async (drawnFor: string | null | undefined, who: Principal, key = {}) => {
    audited.rows.length = 0;
    audited.contexts.length = 0;
    const front = { get: vi.fn(), set: vi.fn() };
    const logger = memoryLogger();
    const answer = await executeCommand(
      who,
      {},
      echo,
      { phone: '98765' },
      {
        drawnFor,
        logger,
        ...key,
        idempotencyFront: { ...memoryKeyValue(), ...front },
      },
    ).then(
      () => 'ran',
      (error: unknown) => (error instanceof DomainError ? error.details?.reason : error),
    );
    return {
      answer,
      asked: front.get.mock.calls.length,
      contexts: audited.contexts.length,
      logger,
    };
  };

  it('is refused before the kept answers, a connection or a line of the trail', async () => {
    const who = principal();
    for (const drawnFor of [newId(), null, '', 'made up', ` ${who.id}`]) {
      const { answer, asked, contexts, logger } = await run(drawnFor, who, {
        idempotencyKey: newId(),
      });
      expect(answer).toBe('person_changed');
      expect({ asked, contexts, trail: audited.rows }).toEqual({
        asked: 0,
        contexts: 0,
        trail: [],
      });
      // The call's own log line keeps it.
      expect(logger.entries.map((entry) => entry.event)).toEqual(['command.completed']);
    }
  });

  it('is not asked of its own person, nor of what no page sends', async () => {
    const who = principal();
    for (const drawnFor of [who.id, undefined]) {
      expect((await run(drawnFor, who)).answer).toBe('ran');
    }
  });
});
