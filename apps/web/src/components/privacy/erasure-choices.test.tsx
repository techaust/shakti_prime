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
import { CaseFacts } from './case-facts';
import { ErasureSection } from './erasure-section';
import { ErasureAfter, ErasureBefore, ErasureWaits } from './erasure-told';
import { ErasePoints } from './privacy-dialogs';
import { useAnswerDraft } from './use-answer-draft';

const none = vi.hoisted(() => () => Promise.reject(new Error('no action runs in these tests')));
vi.mock('../../actions/privacy', () => ({ choosePrivacyItem: none, erasePrivacyRequest: none }));
vi.mock('../../actions/dialling', () => ({ playRecording: none }));
vi.mock('../../actions/documents', () => ({ openDocument: none }));
// The part of the section that loads beside the page, at once.
vi.mock('react', async (original) => {
  const { ErasureChoices } = await import('./erasure-choices');
  return { ...(await original<object>()), lazy: () => ErasureChoices };
});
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
  waits: null,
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
  subjectCustomer: null,
  subjectPhoneLast4: null,
};

const ORDER = '01a2a4b1-de10-7043-9c48-dc321fda95c1';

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
    owner: null,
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
  theirs: null,
  people: 1,
  others: [],
  orders: [],
  version: 'v1',
  ...over,
});

const COMPANIES = { 1: 'First company', 2: 'Second company' };

/** The section as the page puts it together: what it tells comes drawn, around what it asks. */
const section = (
  items: PrivacyItemDto[] | undefined,
  over: Partial<PrivacyRequestDto> = {},
  canWrite = true,
  told: Partial<PrivacyItemsDto> = {},
) => {
  const request = { ...CASE, ...over };
  const before = items === undefined ? undefined : page(items, told);
  return drawn(
    <ErasureSection
      request={request}
      before={before}
      waits={<ErasureWaits request={request} before={before} companies={COMPANIES} />}
      told={
        request.erasure === null && before !== undefined ? (
          <ErasureBefore request={request} before={before} companies={COMPANIES} />
        ) : (
          <ErasureAfter request={request} askDays={90} />
        )
      }
      companies={COMPANIES}
      canWrite={canWrite}
      onErase={() => undefined}
    />,
  );
};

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

  it('say, of a record that names the person, whose copy it enters when it is kept', () => {
    const named = [item({ text: 'Has two fields', namesAsker: true })];
    const shared = section(named, {}, true, { others: ['Ravi'] });
    expect(shared.text).toContain(en.privacy.choices.keepNamed);
    // Nobody else is on the customer, the record names nobody, or it is the customer itself.
    expect(section(named).text).not.toContain(en.privacy.choices.keepNamed);
    const others = section([item({}), item({ kind: 'customer', namesAsker: true })], {}, true, {
      others: ['Ravi'],
    });
    expect(others.text).not.toContain(en.privacy.choices.keepNamed);
  });

  it('say that a customer has a GSTIN, which is asked about even when no one is named', () => {
    const { text } = section([item({ kind: 'customer', text: 'Rao farm', detail: 'gstin' })]);
    expect(text).toContain("Customer's name and GSTIN");
    expect(text).toContain(en.privacy.choices.hasGstin);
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

describe('what a case tells before an erasure', () => {
  const RAO = { id: '01a2a4b1-de10-7043-9c48-dc321fda95c2', name: 'Rao farm' };

  it('says which customer a record is on, never as its author, and who works an enquiry', () => {
    const { html, text } = section([
      item({ customer: RAO }),
      item({ kind: 'lead', text: 'Farmer pumps', detail: 'open', customer: RAO, owner: 'Meena' }),
    ]);
    expect(text).toContain('On the customer Rao farm');
    expect(text).toContain('Worked by Meena');
    expect(html).toContain('#account-leads"');
  });

  it('names a customer once in its own row, with what more is known of it', () => {
    const once = section([item({ kind: 'customer', text: 'Rao farm', customer: RAO })]);
    expect(once.html).toContain('>Rao farm</a>');
    expect(once.html).not.toContain('>Rao farm</p>');
    const more = section([item({ kind: 'customer', text: 'Rao farm, 08', customer: RAO })]);
    expect(more.text).toContain('Rao farm, 08');
  });

  it('says on a record that an open order holds it back', () => {
    const order = { id: ORDER, no: 'SE/12', entityId: 1 };
    expect(section([item({ kind: 'customer', order })]).text).toContain(
      'Order SE/12 is open. If you choose Erase, what the order needs stays until it is closed.',
    );
  });

  it('counts by kind what goes without being asked about, and who else is on the customer', () => {
    const { html, text } = section([], {}, true, {
      own: [
        { kind: 'lead', count: 1 },
        { kind: 'note', count: 2 },
      ],
      others: Array.from({ length: 12 }, (_, i) => `Person ${String(i + 1)}`),
    });
    expect(text).toContain('We can tell that these are theirs: 1 enquiry and 2 notes.');
    expect(html).toContain('theirs=all"');
    expect(text).toContain('Person 10, and 2 more');
    expect(text).not.toContain('Person 11');
    // Not listed until asked for, and nothing said of a person typed in once.
    expect(text).not.toContain(en.privacy.erasure.theirsHide);
    expect(text).not.toContain('typed in');
  });

  it('lists them when asked to, those the viewer may not open by kind alone', () => {
    const { text } = section([], {}, true, {
      own: [{ kind: 'note', count: 3 }],
      theirs: [item({ text: 'Wants a bigger pump' }), item({ closed: 'elsewhere', text: null })],
      people: 2,
    });
    expect(text).toContain('Wants a bigger pump');
    expect(text).toContain(en.privacy.choices.theirsHidden);
    expect(text).toContain('Showing 2 of 3.');
    expect(text).toContain(en.privacy.erasure.theirsHide);
    expect(text).toContain('were typed in 2 times');
  });

  it('names the open orders, as links where the viewer may open them, and says the number goes', () => {
    const { html, text } = section([], {}, true, {
      orders: [
        { id: ORDER, no: 'SE/12', entityId: 1 },
        { id: CASE.id, no: 'SM/3', entityId: null },
      ],
    });
    expect(text).toContain('They have 2 open orders');
    expect(text).toContain('SE/12 , SM/3');
    expect(html).toContain(`href="/orders/1/${ORDER}"`);
    expect(html).not.toContain(CASE.id + '"');
    expect(text).toContain('Their phone number goes at once');
  });

  it('says of someone on the staff that every record is kept', () => {
    const subject = { ...CASE.subject, kind: 'employee' as const };
    expect(section([], { subject }).text).toContain(en.privacy.erasure.staffKept);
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

  const waiting = [{ record: 'documents' as const, count: 1, orderId: ORDER, orderNo: 'SE/12' }];

  it('asks about what was written while the order was open, before the rest is erased', () => {
    const { html, text } = section(
      [item({ text: 'Rang about the pump', namesAsker: true })],
      { ...done, erasure: { ...ERASURE, waiting } },
      true,
      { others: ['Ravi'], own: [{ kind: 'note', count: 2 }] },
    );
    expect(text).toContain(en.privacy.choices.introLeft);
    expect(text).not.toContain(en.privacy.choices.intro);
    expect(text).toContain('Rang about the pump');
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(text).toContain('Written since then, and theirs as well: 2 notes.');
    expect(text).toContain('Other people on the same customer: Ravi.');
    // What went the first time is still told, and the button that erased it does not come back.
    expect(text).toContain(en.privacy.erasure.erasedTitle);
    expect(text).toContain(en.privacy.erasure.eraseLeft);
    expect(html).not.toContain(`>${en.privacy.erasure.eraseRecords}<`);
  });

  it('says who else is on the customer though nothing is asked about, once an order closed', () => {
    const { text } = section([], { ...done, erasure: { ...ERASURE, waiting } }, true, {
      others: ['Asha'],
    });
    expect(text).toContain('Other people on the same customer: Asha.');
  });

  it('says that the case can be finished once an order it waited for has closed', () => {
    const over = { ...done, erasure: { ...ERASURE, waiting } };
    const still = section([], { ...over, waits: 'order' }).text;
    expect(still).toContain(en.privacy.erasure.waitTitle);
    expect(still).not.toContain(en.privacy.erasure.readyTitle);
    const ready = section([], { ...over, waits: 'ready' }).text;
    expect(ready).toContain(en.privacy.erasure.readyTitle);
    expect(ready).toContain(en.privacy.erasure.readyDetail);
    expect(ready).not.toContain(en.privacy.erasure.waitDetail);
  });

  it('erases nothing of what is left when the page could not read it', () => {
    const { html, text } = section(undefined, { ...done, erasure: { ...ERASURE, waiting } });
    expect(text).toContain(en.privacy.erasure.choicesFailed);
    expect(text).toContain('SE/12');
    expect(html).not.toContain('<button');
  });

  it('names what else went the first time, each in words', () => {
    const { text } = section([], {
      ...done,
      erasure: { ...ERASURE, erased: { tasks: 1, chats: 2, calls: 1, enquiry_notes: 3 } },
    });
    for (const words of [
      "1 task's words",
      "2 WhatsApp chats' numbers",
      "1 call's recording and notes",
      '3 notes on enquiries passed to a colleague',
    ]) {
      expect(text).toContain(words);
    }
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
        page={page([])}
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
  });

  it('says nothing of choices when none was asked for, and tells the rest', () => {
    const { text } = drawn(
      <ErasePoints
        joined={null}
        page={{
          own: [{ kind: 'site', count: 2 }],
          people: 2,
          orders: [{ id: ORDER, no: 'SE/12', entityId: 1 }],
        }}
      />,
    );
    expect(text).not.toContain('You chose');
    expect(text).toContain('These are theirs, so they are erased too: 2 site addresses.');
    expect(text).toContain('They were typed in 2 times, and all of them are erased.');
    expect(text).toContain('Order SE/12 is open.');
    expect(text).toContain(en.privacy.dialogs.eraseWriteFirst);
  });

  it('tells, once an order has closed, only of what was written since', () => {
    const { text } = drawn(
      <ErasePoints
        joined={{ erased: 1, reached: 1 }}
        page={page([], { own: [{ kind: 'note', count: 1 }] })}
        chosen={{ erase: [{ kind: 'task', count: 1 }], keep: [{ kind: 'chat', count: 2 }] }}
        left
      />,
    );
    expect(text).toBe(
      "Written since then, and theirs, so erased too: 1 note. You chose to erase: 1 task. You chose to keep: 2 WhatsApp chats. The answer to this person says so. This can't be undone.",
    );
  });

  it('says that our messages go too, wherever a WhatsApp chat goes and nowhere else', () => {
    const { eraseChats } = en.privacy.dialogs;
    const chat = { kind: 'chat' as const, count: 1 };
    const note = { kind: 'note' as const, count: 1 };
    const said = (own: (typeof chat | typeof note)[], erase: typeof own, keep: typeof own) =>
      [true, false].map((left) =>
        drawn(
          <ErasePoints
            joined={null}
            page={page([], { own })}
            chosen={{ erase, keep }}
            left={left}
          />,
        ).text.includes(eraseChats),
      );
    expect(said([chat], [], [])).toEqual([true, true]);
    expect(said([note], [chat], [])).toEqual([true, true]);
    expect(said([note], [note], [chat])).toEqual([false, false]);
  });

  it('says of someone on the staff only that nothing is erased', () => {
    const { text } = drawn(<ErasePoints joined={null} page={page([])} staff />);
    expect(text).toBe(en.privacy.dialogs.eraseStaff);
  });
});

/** Where a name may still stand: the same words on the page and in the answer. */
const NOT_SEARCHED =
  "We don't search free text for a name. A note or a suggestion about another customer may still hold it. So may a question a staff member asked the assistant, which is removed 90 days after it was last used.";
const draftOf = (erasure: PrivacyErasure, max = 2000) => {
  function Draft() {
    return <pre>{useAnswerDraft()(erasure, max, 90)}</pre>;
  }
  return drawn(<Draft />)
    .html.replaceAll('&#x27;', "'")
    .replace(/<\/?pre>/g, '');
};

describe('a chat matched to no customer, on a number somebody else has too', () => {
  const chat = item({ kind: 'chat', text: 'Is my pump ready?' });

  it('is asked about for the number, never as a record of a customer others share', () => {
    const { text } = section([chat]);
    expect(text).toContain(en.privacy.choices.introNumber);
    expect(text).not.toContain('Other people are on the same customer');
    expect(text).toContain(en.privacy.choices.sameNumber);
    expect(text).toContain('Is my pump ready?');
  });

  it('beside records of a shared customer, keeps their words and says so on its own line', () => {
    const { text } = section([chat, item({})], {}, true, { others: ['Ravi'] });
    expect(text).toContain(en.privacy.choices.intro);
    expect(text.split(en.privacy.choices.sameNumber)).toHaveLength(2);
    const onCustomer = item({ kind: 'chat', customer: { id: ORDER, name: 'Asha Farm' } });
    expect(section([onCustomer], {}, true, { others: ['Ravi'] }).text).not.toContain(
      en.privacy.choices.sameNumber,
    );
  });
});

describe('the answer to the person', () => {
  it('starts with what was erased, and names each kind kept with why, said to them', () => {
    expect(draftOf(ERASURE).split('\n')).toEqual([
      'We have erased your records.',
      'We keep these, and this is why:',
      '- WhatsApp chats: we could not tell whether they are yours or belong to someone else',
      '- The record of who did what, without personal details: the law requires a record of changes',
      '- The customer you were on, with what belongs to its other people: other people are on the same customer, so it stays for them',
      NOT_SEARCHED,
    ]);
  });

  it('never claims an erasure that took nothing, and never cuts a line short', () => {
    expect(draftOf({ ...ERASURE, erased: {} })).toContain(en.privacy.answerDraft.nothing);
    const short = draftOf(ERASURE, 520);
    expect(short.length).toBeLessThanOrEqual(520);
    // Where a name may still stand is never what is left out.
    expect(short.split('\n').slice(-2)).toEqual([en.privacy.answerDraft.more, NOT_SEARCHED]);
    expect(short).toContain('WhatsApp chats');
  });
});

describe('what an erasure tells once it is done', () => {
  const after = (over: Partial<PrivacyRequestDto> = {}) =>
    drawn(
      <ErasureAfter
        request={{
          ...CASE,
          erasedAt: '2026-11-26T05:00:00.000Z',
          erasure: { ...ERASURE, erased: { messages: 4, assistant_drafts: 2 } },
          ...over,
        }}
        askDays={90}
      />,
    ).text;

  it('counts what the assistants wrote, and says where a name may still stand', () => {
    const text = after();
    expect(text).toContain('4 WhatsApp messages');
    expect(text).toContain('2 suggestions an assistant wrote about them');
    // Last, after what was kept and why, with the days a question is kept.
    expect(text.endsWith(NOT_SEARCHED)).toBe(true);
  });

  it('says it of somebody on the staff too, in the answer to them as on the page', () => {
    expect(after({ subject: { ...CASE.subject, kind: 'employee' } })).toContain(NOT_SEARCHED);
    expect(draftOf({ ...ERASURE, erased: {} }).endsWith(NOT_SEARCHED)).toBe(true);
  });
});

describe('the person of a case', () => {
  const said = (over: Partial<PrivacyRequestDto>) =>
    drawn(<CaseFacts request={{ ...CASE, ...over }} />).text;

  it('is told from another of the same name by their customer and phone', () => {
    const text = said({ subjectCustomer: 'Rao farm', subjectPhoneLast4: '0021' });
    expect(text).toContain('On the customer Rao farm, phone ending 0021');
    expect(said({ subjectCustomer: null, subjectPhoneLast4: null })).not.toContain(
      'On the customer',
    );
  });

  it('is named as erased, or as not shown, never by an empty name', () => {
    expect(said({ subject: { ...CASE.subject, name: '' } })).toContain(en.privacy.personErased);
    expect(said({ subject: { ...CASE.subject, name: null } })).toContain(en.privacy.personHidden);
  });
});
