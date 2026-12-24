import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubBrowser } from './mount-hook';

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.doUnmock('./sign-in-after');
  vi.unstubAllGlobals();
});

describe('leaveIfSignedOut (WEB-7)', () => {
  it('goes to sign-in and back to this screen, and stays for any other failure', async () => {
    const { visited } = stubBrowser();
    const { leaveIfSignedOut } = await import('./use-command');
    leaveIfSignedOut('forbidden');
    leaveIfSignedOut('unauthorized');
    await vi.waitFor(() => {
      expect(visited).toEqual(['/sign-in?reason=session_ended&returnTo=%2Fcalling']);
    });
  });

  it('goes to sign-in without a way back when the code for it does not come', async () => {
    vi.doMock('./sign-in-after', () => {
      throw new Error('no signal');
    });
    const { visited } = stubBrowser();
    const { leaveIfSignedOut } = await import('./use-command');
    leaveIfSignedOut('unauthorized');
    await vi.waitFor(() => {
      expect(visited).toEqual(['/sign-in?reason=session_ended']);
    });
  });
});
