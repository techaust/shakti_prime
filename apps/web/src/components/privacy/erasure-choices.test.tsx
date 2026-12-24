import type {
  PrivacyErasure,
  PrivacyItemDto,
  PrivacyItemsDto,
  PrivacyRequestDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ErasureSection } from './erasure-section';
import { ErasePoints } from './privacy-dialogs';
import { useAnswerDraft } from './use-answer-draft';

const none = vi.hoisted(() => () => Promise.reject(new Error('no action runs in these tests')));
vi.mock('../../actions/privacy', () => ({ choosePrivacyItem: none, erasePrivacyRequest: none }));
vi.mock('../../actions/dialling', () => ({ playRecording: none }));
vi.mock('../../actions/documents', () => ({ openDocument: none }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/** The page as its words, and the raw markup for what is not a word. */
function drawn(node: ReactNode): { html: string; text: string } {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replace(/\s+/g, ' ')
    .trim();
  return { html, text };
}

const CASE: PrivacyRequestDto = {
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
  details: 'Asked by letter',
  stateChangedAt: '2026-11-25T05:00:00.000Z',
  createdAt: '2026-11-25T05:00:00.000Z',
  handledBy: null,
  answer: null,
  refusedReason: null,
  closedAt: null,
  export: null,
  erasedAt: null,
  erasure: null,
  joinedCustomers: null,
  leadOfSeveral: false,
  waitingOrders: [],
};

let n = 0;
function item(over: Partial<PrivacyItemDto>): PrivacyItemDto {
  n += 1;
  return {
    kind: 'note',
    recordId: `01a2a4b1-de10-7043-9c48-${String(n).padStart(12, '0')}`,
    entityId: 1,
    at: '2026-11-20T05:00:00.000Z',
    closed: null,
    uploadedBy: null,
    text: 'Gate is on the left',
    detail: null,
    customer: null,
    namesAsker: false,
    choice: null,
    order: null,
    ...over,
  };
}

/** The page's reading of a case: these records to choose about, and what is told beside them. */
const page = (items: PrivacyItemDto[], over: Partial<PrivacyItemsDto> = {}): PrivacyItemsDto => ({
  items,
  own: [],
  people: 1,
  others: [],
  orders: [],
  version: 'v1',
  ...over,
});

const section = (
  items: PrivacyItemDto[] | undefined,
  request: Partial<PrivacyRequestDto> = {},
  canWrite = true,
) =>
  drawn(
    <ErasureSection
      request={{ ...CASE, ...request }}
      before={items === undefined ? undefined : page(items)}
      companies={{ 1: 'First company', 2: 'Second company' }}
      canWrite={canWrite}
      onErase={() => undefined}
    />,
  );

describe('the records an erasure asks about', () => {
  it('are shown one line each by kind, with what Erase takes, and none chosen for the person', () => {
    const { html, text } = section([
      item({ kind: 'chat', text: 'Please send the price' }),
      item({ text: 'Has two fields', namesAsker: true }),
      item({ kind: 'document', text: 'bill.pdf', detail: 'electricity_bill' }),
    ]);
    // By kind in one order, whatever order they came in.
    expect(text.indexOf('Has two fields')).toBeLessThan(text.indexOf('bill.pdf'));
    expect(text.indexOf('bill.pdf')).toBeLessThan(text.indexOf('Please send the price'));
    for (const words of [
      en.privacy.choices.takes.note,
      en.privacy.choices.takes.chat,
      'Electricity bill',
      en.privacy.choices.named,
      en.privacy.choices.openPaper,
      '3 of 3 records still need a choice.',
    ]) {
      expect(text).toContain(words);
    }
    expect(html.match(/type="radio"/g)).toHaveLength(6);
    expect(html).not.toContain('checked=""');
    // Each pair of buttons says which record it is about.
    expect(text).toContain('Choose for: Note, 20-11-2026, Has two fields');
  });

  it('that the viewer may not open are told by kind and day, with who can choose', () => {
    const { html, text } = section([
      item({ closed: 'elsewhere', text: null, entityId: 2 }),
      item({ kind: 'site', closed: 'elsewhere', text: null, entityId: null }),
      item({ closed: 'elsewhere', text: null, entityId: 3, choice: 'keep' }),
    ]);
    expect(html).not.toContain('type="radio"');
    expect(text).toContain('An Executive who also works in Second company needs to choose.');
    expect(text).toContain(en.privacy.choices.hidden);
    expect(text).toContain('2 of 3 records still need a choice.');
  });

  it('that no one who handles a case could open are still chosen about, with what is told of them', () => {
    const kept = { id: '01a2a4b1-de10-7043-9c48-dc321fda95c2', name: 'Rao farm' };
    const { html, text } = section([
      item({ kind: 'upload', closed: 'uploader', uploadedBy: 'Meena', text: null }),
      item({ kind: 'upload', closed: 'uploader', text: null }),
      item({ kind: 'customer', closed: 'joined', text: null, entityId: null, customer: kept }),
    ]);
    expect(html.match(/type="radio"/g)).toHaveLength(6);
    expect(text).toContain('Only Meena, who uploaded this file, can see it.');
    expect(text).toContain(en.privacy.choices.onlyUploader);
    expect(text).toContain(en.privacy.choices.joinedAway);
    expect(text).toContain('Rao farm');
  });

  it('are shown twenty of a kind at a time, and long words behind one press', () => {
    const many = Array.from({ length: 45 }, (_, i) => item({ text: `Note number ${String(i)}` }));
    const { html, text } = section(many);
    expect(html.match(/<li /g)).toHaveLength(20);
    expect(text).toContain('Show 20 more');
    expect(text).toContain('45 of 45 records still need a choice.');
    const long = section([item({ text: 'word '.repeat(100) })]);
    expect(long.text).toContain(en.privacy.choices.readAll);
  });

  it('are none on a customer of the person’s own, and nothing is erased when they could not be read', () => {
    const own = section([]);
    expect(own.text).not.toContain(en.privacy.choices.title);
    expect(own.text).toContain(en.privacy.erasure.eraseRecords);
    const failed = section(undefined);
    expect(failed.text).toContain(en.privacy.erasure.choicesFailed);
    expect(failed.html).not.toContain('<button');
  });

  it('are not offered to who may only read, nor before work starts', () => {
    expect(section([], {}, false).html).not.toContain('<button');
    expect(section([], { state: 'received' }).html).not.toContain('<button');
  });

  it('a case about a lead whose customer has several people asks for the person instead', () => {
    const { html, text } = section([], { leadOfSeveral: true });
    expect(text).toContain(en.privacy.erasure.nameOneTitle);
    expect(html).not.toContain('<button');
  });
});

type Kept = PrivacyErasure['kept'][number];
const kept = (record: Kept['record'], reason: Kept['reason']): Kept => ({
  record,
  count: 1,
  reason,
});
const ERASURE: PrivacyErasure = {
  erased: { people: 1, notes: 2 },
  kept: [
    kept('audit_trail', 'audit_trail'),
    kept('shared_customer', 'other_people'),
    kept('chats', 'may_be_others'),
  ],
  waiting: [],
};
const ORDER = '01a2a4b1-de10-7043-9c48-dc321fda95c1';

describe('once erased', () => {
  const done = { erasedAt: '2026-11-26T05:00:00.000Z' };

  it('names each order the rest waits for, as a link only where the viewer may open it', () => {
    const waiting = [
      { record: 'documents' as const, count: 2, orderId: ORDER, orderNo: 'SE/12' },
      { record: 'customer' as const, count: 1, orderId: CASE.id, orderNo: 'SE/13' },
    ];
    const { html, text } = section([], {
      ...done,
      erasure: { ...ERASURE, waiting },
      waitingOrders: [ORDER],
    });
    expect(text).toContain('2 papers: kept until order SE/12 is closed');
    expect(text).toContain("The customer's name: kept until order SE/13 is closed");
    expect(html).toContain(`href="/orders/1/${ORDER}"`);
    expect(html).not.toContain(`href="/orders/1/${CASE.id}"`);
    expect(text).toContain(en.privacy.erasure.eraseLeft);
  });

  it('says nothing of an order when none is waited for', () => {
    const { text } = section([], { ...done, erasure: ERASURE });
    expect(text).not.toContain(en.privacy.erasure.waitTitle);
    expect(text).toContain('WhatsApp chats: we could not tell');
  });
});

describe('the last question before an erasure', () => {
  it('names what was chosen to go and to stay, by kind with counts', () => {
    const { text } = drawn(
      <ErasePoints
        joined={null}
        chosen={{
          erase: [
            { kind: 'note', count: 2 },
            { kind: 'chat', count: 1 },
          ],
          keep: [{ kind: 'document', count: 4 }],
        }}
      />,
    );
    expect(text).toContain('You chose to erase: 2 notes and 1 WhatsApp chat.');
    expect(text).toContain('You chose to keep: 4 papers.');
    // Of what cannot be told apart nothing goes but what was chosen, so nothing more is promised.
    expect(text).toContain(en.privacy.dialogs.eraseRemovesShared);
    expect(text).not.toContain(en.privacy.dialogs.eraseRemoves);
  });
});

describe('the answer to the person', () => {
  const draftOf = (erasure: PrivacyErasure, max = 2000) => {
    function Draft() {
      return <pre>{useAnswerDraft()(erasure, max)}</pre>;
    }
    return drawn(<Draft />)
      .html.replaceAll('&#x27;', "'")
      .replace(/<\/?pre>/g, '');
  };

  it('starts with what was erased, and names each kind kept with why, said to them', () => {
    expect(draftOf(ERASURE).split('\n')).toEqual([
      'We have erased your records.',
      'We keep these, and this is why:',
      '- WhatsApp chats: we could not tell whether they are yours or belong to someone else on the same customer',
      '- The record of who did what, without personal details: the law requires a record of changes',
      '- The customer you were on, with what belongs to its other people: other people are on the same customer, so it stays for them',
    ]);
  });

  it('never claims an erasure that took nothing, and never cuts a line short', () => {
    expect(draftOf({ ...ERASURE, erased: {} })).toContain(en.privacy.answerDraft.nothing);
    const short = draftOf(ERASURE, 260);
    expect(short.length).toBeLessThanOrEqual(260);
    expect(short.split('\n').at(-1)).toBe(en.privacy.answerDraft.more);
    expect(short).toContain('WhatsApp chats');
  });
});
