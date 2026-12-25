import { DomainError, type Principal, type SyncCommand } from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syncPush } from './push';

// The push's order rules (docs/03-roadmap-appendix/phase4.md §7.4, ADR 0012) without a database:
// each command's outcome is set here, and the push answers and holds as the rules say. The push on
// Postgres, through the routes, is proved in `apps/web/tests/sync.test.ts`.

const outcomes = new Map<string, () => unknown>();

vi.mock('../command/execute', () => ({
  executeCommand: (
    _principal: Principal,
    _scope: unknown,
    _command: unknown,
    _input: unknown,
    options: { idempotencyKey: string },
  ) => {
    const outcome = outcomes.get(options.idempotencyKey);
    return Promise.resolve().then(() => (outcome === undefined ? { ok: true } : outcome()));
  },
  executeQuery: (_principal: Principal, _scope: unknown, _fn: unknown, options: { name: string }) =>
    Promise.resolve(options.name === 'syncUsedKeys' ? new Set<string>() : new Map()),
}));

const principal = { id: '01990000-0000-7000-8000-000000000e01' } as unknown as Principal;
const P1 = '01990000-0000-7000-8000-000000000e11';
const P2 = '01990000-0000-7000-8000-000000000e12';
let serial = 0x100;

function step(projectId: string, fails?: () => unknown): SyncCommand {
  serial += 1;
  const command: SyncCommand = {
    id: `01990000-0000-7000-8000-000000000${serial.toString(16)}`,
    name: 'projects.milestone.complete',
    input: { entityId: 2, projectId, milestoneKey: `step_${String(serial)}` },
    idempotencyKey: crypto.randomUUID(),
    clientTime: '2026-11-28T06:00:00.000Z',
  };
  if (fails !== undefined) outcomes.set(command.idempotencyKey, fails);
  return command;
}

const busy = () => {
  throw new DomainError('conflict', 'x', { reason: 'concurrent_change' });
};
const crashed = () => {
  throw new Error('boom');
};
const doneElsewhere = () => {
  throw new DomainError('conflict', 'x', { reason: 'milestone_out_of_order' });
};

describe('the order of a push', () => {
  beforeEach(() => {
    outcomes.clear();
  });

  it('holds every later command of a project behind one refused for now, and runs the others', async () => {
    const first = step(P1, busy);
    const sameProject = step(P1);
    const other = step(P2);
    const laterStill = step(P1);
    const results = await syncPush(principal, [first, sameProject, other, laterStill], {
      requestId: 'push-order',
      execute: { drawnFor: undefined },
    });
    expect(results.map((r) => r.status)).toEqual(['rejected', 'held', 'applied', 'held']);
    expect(results[0]).toMatchObject({ error: { code: 'conflict', reason: 'concurrent_change' } });
    expect(results[1]).toMatchObject({ blockedBy: first.idempotencyKey });
    expect(results[3]).toMatchObject({ blockedBy: first.idempotencyKey });
  });

  it('holds the project behind an unexpected failure too', async () => {
    const first = step(P1, crashed);
    const results = await syncPush(principal, [first, step(P1)], {
      requestId: 'push-crash',
      execute: { drawnFor: undefined },
    });
    expect(results.map((r) => r.status)).toEqual(['rejected', 'held']);
    expect(results[0]).toMatchObject({ error: { code: 'internal' } });
  });

  it("holds only the same record behind a conflict, for the person's choice", async () => {
    const first = step(P1, doneElsewhere);
    const again = { ...step(P1), id: first.id };
    const results = await syncPush(principal, [first, again, step(P1)], {
      requestId: 'push-conflict',
      execute: { drawnFor: undefined },
    });
    expect(results.map((r) => r.status)).toEqual(['conflict', 'held', 'applied']);
  });
});
