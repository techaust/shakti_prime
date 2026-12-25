import type { PrivacyRequestRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PrivacyRegisterScreen } from './privacy-register-screen';

vi.mock('../../actions/privacy', () => ({
  listPrivacyRequests: () => Promise.reject(new Error('no action runs in these tests')),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));

const row = (over: Partial<PrivacyRequestRowDto>): PrivacyRequestRowDto => ({
  id: '01a2a4b1-de10-7043-9c48-dc321fda95b7',
  entityId: 1,
  kind: 'erasure',
  subject: {
    kind: 'contact',
    id: '01a2a4b1-de10-7043-9c48-dc321fda95b8',
    name: 'Asha',
    accountId: null,
  },
  receivedOn: '2026-11-25',
  dueOn: '2026-12-25',
  state: 'in_progress',
  overdue: false,
  waits: null,
  ...over,
});

const drawn = (over: Partial<PrivacyRequestRowDto>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <PrivacyRegisterScreen
        initial={{ items: [row(over)], nextCursor: null, counts: { open: 1, all: 1 } }}
        entityId={1}
        view="open"
        companies={{ 1: 'First company' }}
        contact={null}
        canWrite
      />
    </NextIntlClientProvider>,
  );

describe('the list of privacy cases', () => {
  it('marks an erasure that waits for an order, and one that can be finished', () => {
    const { order, ready } = en.privacy.waits;
    expect(drawn({ waits: 'order' })).toContain(order);
    expect(drawn({ waits: 'order' })).not.toContain(ready);
    expect(drawn({ waits: 'ready' })).toContain(ready);
    expect(drawn({ waits: 'ready' })).not.toContain(order);
  });

  it('says of every other case only whether it is overdue', () => {
    const plain = drawn({ overdue: true });
    expect(plain).toContain(en.privacy.overdue);
    for (const words of Object.values(en.privacy.waits)) expect(plain).not.toContain(words);
  });
});
