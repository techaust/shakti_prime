import type { PrivacyRequestRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PrivacyCases } from './privacy-cases';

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
      <PrivacyCases
        initial={{ items: [row(over)], nextCursor: null, counts: { open: 1, all: 1 } }}
        entityId={1}
        view="open"
        today="2026-12-28"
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

  it('says of every other case only how near its day is', () => {
    const plain = drawn({ overdue: true });
    expect(plain).toContain('3 days late');
    const { order, ready } = en.privacy.waits;
    for (const words of [order, ready]) expect(plain).not.toContain(words);
  });

  it('never calls a case late that waits for an order, which nobody can finish', () => {
    expect(drawn({ waits: 'order' })).not.toContain('late');
    expect(drawn({ waits: 'ready' })).toContain('3 days late');
  });
});
