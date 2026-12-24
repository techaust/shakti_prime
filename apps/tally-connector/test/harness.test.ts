import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { removeInTries, tempDir } from './harness';

// These cases wait on real timers, late on a busy Windows machine.
vi.setConfig({ testTimeout: 30_000 });

function inUse(code: string): Error {
  return Object.assign(new Error(`${code}, still in use`), { code });
}

describe('removing a test’s folder', () => {
  it('tries again while the folder is in use, and then removes it', async () => {
    const { dir, remove } = tempDir();
    writeFileSync(join(dir, 'outbox.sqlite'), 'held');
    let calls = 0;
    await removeInTries(
      () => {
        calls += 1;
        if (calls < 3) throw inUse('EPERM');
        remove();
      },
      5,
      1,
    );
    expect(calls).toBe(3);
    expect(existsSync(dir)).toBe(false);
  });

  it('gives up with the folder’s own error when it never goes', async () => {
    let calls = 0;
    const never = () => {
      calls += 1;
      throw inUse('EBUSY');
    };
    await expect(removeInTries(never, 4, 1)).rejects.toThrow('EBUSY, still in use');
    expect(calls).toBe(4);
  });

  it('does not try again after an error that waiting cannot end', async () => {
    let calls = 0;
    const broken = () => {
      calls += 1;
      throw inUse('EINVAL');
    };
    await expect(removeInTries(broken, 4, 1)).rejects.toThrow('EINVAL');
    expect(calls).toBe(1);
  });
});
