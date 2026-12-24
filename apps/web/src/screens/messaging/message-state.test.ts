import type { WhatsAppTemplateSettingsDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { companyMessage, companyMessages, customerMessage, isHeld } from './message-state';

type Status = WhatsAppTemplateSettingsDto['templates'][number]['status'];

const settings = (status: Status, isActive = true) => ({
  templates: [
    {
      id: 'template',
      entityId: 1,
      name: 'order_ok',
      label: 'Order is confirmed',
      language: 'en' as const,
      category: 'utility' as const,
      status,
      params: ['Order', 'Total'],
      buttons: [],
      header: 'none' as const,
      purpose: null,
      statusAt: null,
    },
  ],
  milestones: [
    {
      id: 'milestone',
      entityId: 1,
      milestone: 'order_confirmed' as const,
      templateId: 'template',
      isActive,
    },
  ],
});
const stateOf = (status: Status, isActive?: boolean) =>
  companyMessage(settings(status, isActive), 1, 'order_confirmed').state;

describe('whether a message reaches customers', () => {
  it('follows WhatsApp’s review of its template', () => {
    expect(stateOf('approved')).toBe('on');
    expect(stateOf('pending')).toBe('waiting');
    expect(stateOf('rejected')).toBe('refused');
    expect(stateOf('paused')).toBe('stopped');
    expect(stateOf('disabled')).toBe('stopped');
  });

  it('says switched off whatever the review, and does not count it as held', () => {
    for (const status of ['approved', 'pending', 'rejected'] as const) {
      expect(stateOf(status, false)).toBe('off');
    }
    expect(isHeld({ state: 'off' })).toBe(false);
    expect(isHeld({ state: 'on' })).toBe(false);
    expect(isHeld({ state: 'stopped' })).toBe(true);
  });

  it('has every message of a company, held where nothing is chosen, and no other company’s', () => {
    const own = companyMessages(settings('approved'), 1);
    expect(own).toHaveLength(9);
    expect(own.filter(isHeld)).toHaveLength(8);
    expect(companyMessages(settings('approved'), 2).every(isHeld)).toBe(true);
  });

  it('opens a page for a message that is one, and for nothing else', () => {
    expect(customerMessage('order_confirmed')).toBe('order_confirmed');
    expect(customerMessage('toString')).toBeUndefined();
    expect(customerMessage('welcome')).toBeUndefined();
  });
});
