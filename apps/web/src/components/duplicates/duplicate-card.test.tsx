import { DuplicateReasonSchema, DuplicateRowDto, type DuplicateSideDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { DuplicateCard } from './duplicate-card';

vi.mock('../../actions/duplicates', () => ({ dismissDuplicate: vi.fn() }));

// Two customers of one name are told apart on the card (D1, D2); the merge question shows the same
// facts beside each choice (`useSideFacts`).

const side = (n: number, facts: Partial<DuplicateSideDto>): DuplicateSideDto => ({
  accountId: `01990000-0000-7000-8000-00000000e00${String(n)}`,
  accountName: 'Meera',
  accountType: 'farm',
  phoneLast4: null,
  village: null,
  entityIds: [1],
  addedAt: '2026-10-03T06:00:00.000Z',
  addedByName: null,
  holds: { leads: 0, quotes: 0, orders: 0 },
  opportunityId: null,
  pipelineName: null,
  stageName: null,
  opportunityState: null,
  ownerName: null,
  ...facts,
});

const pair = (facts: Partial<DuplicateRowDto> = {}): DuplicateRowDto =>
  DuplicateRowDto.parse({
    id: '01990000-0000-7000-8000-00000000e010',
    entityId: 1,
    kind: 'customer',
    reason: DuplicateReasonSchema.enum.name_village,
    signals: ['same_name'],
    confidence: 60,
    state: 'open',
    createdAt: '2026-12-06T04:30:00.000Z',
    first: side(1, {}),
    second: side(2, {}),
    mergeByManager: false,
    ...facts,
  });

const card = (row: DuplicateRowDto, canMerge = true) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <DuplicateCard
        row={row}
        companies={{ 1: 'Shakti Supreme' }}
        canMerge={canMerge}
        onMerge={vi.fn()}
        onDismissed={vi.fn()}
      />
    </NextIntlClientProvider>,
  );

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]?.replace(/<[^>]*>/g, ''));

describe('the duplicate card', () => {
  it('says when and by whom each customer was added, and what the reader sees of each', () => {
    const html = card(
      pair({
        first: side(1, {
          phoneLast4: '4321',
          village: 'Bagru',
          addedAt: '2026-12-01T05:00:00.000Z',
          addedByName: 'Asha',
          holds: { leads: 2, quotes: 1, orders: 0 },
        }),
      }),
    );
    for (const fact of [
      'Phone ending 4321',
      'Bagru',
      'Added on 01-12-2026 by Asha',
      // Whose count it is: what this reader may see, not all the customer has.
      'You can see: 2 leads, 1 quote, no orders<',
      'No phone recorded',
      'No village recorded',
      'Added on 03-10-2026<',
      'You can see: no leads, no quotes, no orders<',
    ]) {
      expect(html).toContain(fact);
    }
  });

  // A team lead viewing several companies cannot merge a customer who is with another company too:
  // the card says who can, where Merge would be, and does not offer what will be refused. It names
  // the merge, since the one button beside it is "Not the same".
  const askManager = en.duplicates.mergeByManager;

  it('offers Merge to a person who may merge the pair, and nothing about a manager', () => {
    const html = card(pair());
    expect(buttons(html)).toEqual([en.duplicates.notSame, en.duplicates.merge]);
    expect(html).not.toContain(askManager);
  });

  it('says whose work the merge is in place of Merge, and still sets the pair aside', () => {
    const html = card(pair({ mergeByManager: true }));
    expect(buttons(html)).toEqual([en.duplicates.notSame]);
    expect(html).toContain(askManager);
    expect(askManager).toMatch(/Ask a General Manager or an Executive to merge them\.$/);
  });

  it('offers neither, and says nothing of it, to a person who merges nothing', () => {
    const html = card(pair({ mergeByManager: true }), false);
    expect(buttons(html)).toEqual([]);
    expect(html).not.toContain(askManager);
  });
});
