import { ImportJobStateSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { importJobMachine } from '../state-machines/machines/import-job';
import { assertImportJobMove, canMoveImportJob, IMPORT_JOB_TRANSITIONS } from './job-state';
import { importRowKey, rollbackChunks } from './row-key';

describe('import job states', () => {
  it('lists every state, and nothing leaves a rolled-back job', () => {
    expect(Object.keys(IMPORT_JOB_TRANSITIONS).sort()).toEqual(
      [...ImportJobStateSchema.options].sort(),
    );
    expect(IMPORT_JOB_TRANSITIONS.rolled_back).toEqual([]);
    expect(IMPORT_JOB_TRANSITIONS.discarded).toEqual([]);
  });

  it('makes the same moves as the machine that documents them', () => {
    const drawn = Object.fromEntries(
      ImportJobStateSchema.options.map((from) => [
        from,
        [
          ...new Set(
            importJobMachine.transitions
              .filter((t) => t.from !== 'new' && t.from.includes(from))
              .map((t) => t.to),
          ),
        ].sort(),
      ]),
    );
    const checked = Object.fromEntries(
      Object.entries(IMPORT_JOB_TRANSITIONS).map(([from, to]) => [from, [...to].sort()]),
    );
    expect(drawn).toEqual(checked);
  });

  it.each([
    ['uploaded', 'mapped'],
    ['mapped', 'previewed'],
    ['previewed', 'mapped'],
    ['previewed', 'committing'],
    ['committing', 'committed'],
    ['committing', 'failed'],
    // Rows held back while the rest went in, and the undo of those that did.
    ['committing', 'previewed'],
    ['previewed', 'rolled_back'],
    ['committed', 'rolled_back'],
    ['failed', 'rolled_back'],
    ['uploaded', 'discarded'],
    ['mapped', 'discarded'],
    ['previewed', 'discarded'],
  ] as const)('allows %s → %s', (from, to) => {
    expect(canMoveImportJob(from, to)).toBe(true);
  });

  it.each([
    ['uploaded', 'previewed'],
    ['uploaded', 'committing'],
    ['mapped', 'committing'],
    ['committing', 'mapped'],
    ['committed', 'committing'],
    ['failed', 'committing'],
    ['rolled_back', 'committing'],
    ['uploaded', 'rolled_back'],
    ['committing', 'discarded'],
    ['committed', 'discarded'],
    ['failed', 'discarded'],
    ['rolled_back', 'discarded'],
    ['discarded', 'mapped'],
    ['discarded', 'committing'],
  ] as const)('refuses %s → %s with a reason', (from, to) => {
    let error: unknown;
    try {
      assertImportJobMove(from, to);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'import_job_state' } });
  });
});

describe('row keys and rollback order', () => {
  it('gives one row of one job the same UUID every time, and other rows others', () => {
    const job = '01990000-0000-7000-8000-000000000001';
    const key = importRowKey(job, 7);
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(importRowKey(job, 7)).toBe(key);
    expect(importRowKey(job, 8)).not.toBe(key);
    expect(importRowKey('01990000-0000-7000-8000-000000000002', 7)).not.toBe(key);
  });

  it('undoes the newest rows first, in chunks', () => {
    expect(rollbackChunks([3, 1, 5, 2, 4], 2)).toEqual([[5, 4], [3, 2], [1]]);
    expect(rollbackChunks([], 500)).toEqual([]);
  });
});
