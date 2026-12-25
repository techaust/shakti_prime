import { redirect } from 'next/navigation';
import { describe, expect, it } from 'vitest';
import { publicErrorKeys } from '../../auth/public-errors';
import { NO_ANSWER, settleForm } from './settle-form';

describe('settleForm', () => {
  it("passes the form's own answer on", async () => {
    await expect(settleForm(() => Promise.resolve({ error: 'sign_in_failed' }))).resolves.toEqual({
      error: 'sign_in_failed',
    });
  });

  it('says that no answer came when the call failed on the way', async () => {
    await expect(
      settleForm(() => Promise.reject(new TypeError('Failed to fetch'))),
    ).resolves.toEqual({ error: NO_ANSWER });
  });

  it('says that the site is closed when that is why the call failed', async () => {
    await expect(settleForm(() => Promise.reject(new Error('site_closed')))).resolves.toEqual({
      error: 'site_closed_save',
    });
    for (const groups of [['signIn'], ['setPassword'], ['twoFactor']]) {
      expect(publicErrorKeys(groups)).toContain('site_closed_save');
    }
  });

  it('lets a redirect through: signing in ends in one', async () => {
    await expect(
      settleForm(async () => {
        await Promise.resolve();
        redirect('/home');
      }),
    ).rejects.toThrow('NEXT_REDIRECT');
  });
});
