import { describe, expect, it } from 'vitest';
import { cmcRegisterHref, cmcRegisterState, cmcRenewable, sendShown } from './handover';

const at = '2026-12-03T10:00:00.000Z';

describe('the Handover tab’s messages (J11)', () => {
  it('reads a message never recorded, refused or failed as not sent', () => {
    expect(sendShown(undefined)).toBe('notSent');
    for (const messageStatus of ['failed', 'refused'] as const) {
      expect(
        sendShown({ milestone: 'handover_kit', outcome: 'queued', messageStatus, recordedAt: at }),
      ).toBe('notSent');
    }
  });

  it('reads a held message as waiting for its template, a queued one as waiting to go', () => {
    expect(
      sendShown({ milestone: 'installed', outcome: 'held', messageStatus: null, recordedAt: at }),
    ).toBe('held');
    expect(
      sendShown({
        milestone: 'installed',
        outcome: 'queued',
        messageStatus: 'queued',
        recordedAt: at,
      }),
    ).toBe('waiting');
  });

  it('reads a sent, delivered or read message as sent', () => {
    for (const messageStatus of ['sent', 'delivered', 'read'] as const) {
      expect(
        sendShown({ milestone: 'installed', outcome: 'queued', messageStatus, recordedAt: at }),
      ).toBe('sent');
    }
  });
});

describe('the CMC register (J11)', () => {
  it('renews a term due or ended, never one running or renewed', () => {
    expect(cmcRenewable('due')).toBe(true);
    expect(cmcRenewable('expired')).toBe(true);
    expect(cmcRenewable('active')).toBe(false);
    expect(cmcRenewable('renewed')).toBe(false);
  });

  it('opens on the due terms, and keeps a state the address names', () => {
    expect(cmcRegisterState(undefined)).toBe('due');
    expect(cmcRegisterState('nothing')).toBe('due');
    expect(cmcRegisterState('expired')).toBe('expired');
    expect(cmcRegisterHref(2, 'active')).toBe('/projects/cmc?company=2&state=active');
  });
});
