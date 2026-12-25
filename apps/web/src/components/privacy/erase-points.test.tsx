import type { PrivacyJoinedCustomers } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ErasePoints } from './privacy-dialogs';

vi.mock('../../actions/privacy', () => ({}));

function points(joined: PrivacyJoinedCustomers | null): string[] {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ErasePoints joined={joined} page={{ own: [], people: 1, orders: [] }} />
    </NextIntlClientProvider>,
  );
  return [...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => (m[1] ?? '').replaceAll('&#x27;', "'"));
}

const ONE =
  "Another customer was merged into this person's customer. That customer's details are erased too.";
const TWO =
  "2 other customers were merged into this person's customer. Their details are erased too.";
const UNDO_FIRST =
  "If a customer was merged by mistake, undo that merge on the customer's page first. It can't be undone after this.";

describe('what an erasure does, before it is confirmed', () => {
  it('says how many merged customers are erased too, and that a wrong merge is undone first', () => {
    expect(points({ erased: 1, reached: 1 })).toEqual(expect.arrayContaining([ONE, UNDO_FIRST]));
    expect(points({ erased: 2, reached: 3 })).toEqual(expect.arrayContaining([TWO, UNDO_FIRST]));
  });

  it('says only the second when the merged customers stay for their other people', () => {
    const shown = points({ erased: 0, reached: 1 });
    expect(shown).toContain(UNDO_FIRST);
    expect(shown.some((p) => p.includes('erased too'))).toBe(false);
  });

  it('says how many enquiries that stay are archived, since nobody is left to call', () => {
    const chosen = (archived?: number) =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
          <ErasePoints
            joined={null}
            page={{ own: [], people: 1, orders: [] }}
            chosen={{
              erase: [],
              keep: [{ kind: 'lead', count: 2, ...(archived === undefined ? {} : { archived }) }],
            }}
          />
        </NextIntlClientProvider>,
      );
    expect(chosen(1)).toContain('1 enquiry you keep is archived');
    expect(chosen()).not.toContain('archived');
  });

  it('says neither with no merge', () => {
    expect(points({ erased: 0, reached: 0 })).toHaveLength(4);
    expect(points(null)).toHaveLength(4);
  });
});
