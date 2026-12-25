import type { InboxItemDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { passedOn, reply, suggestion } from '../../testing/inbox-items';
import { there } from '../../testing/there';
import { InboxItem } from './inbox-item';

vi.mock('../../actions/agents', () => ({
  quoteSuggestion: vi.fn(),
  recheckAnsweredMessages: vi.fn(),
}));

// One item of the Agent Inbox, open: what it says, what can be changed in it and its buttons.

const words = en.agentInbox;

function render(item: InboxItemDto, over: Partial<Parameters<typeof InboxItem>[0]> = {}): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <InboxItem
        item={item}
        company={undefined}
        draft={{}}
        onDraft={() => undefined}
        problem={undefined}
        failure={undefined}
        gone={false}
        onDecide={() => undefined}
        {...over}
      />
    </NextIntlClientProvider>,
  );
}

const buttonsOf = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) => m[1]?.replace(/<[^>]*>/g, ''));

describe('a drafted reply', () => {
  it('shows the message it answers as plain text, whatever the customer typed', () => {
    const item = reply(1, 'Asha');
    const html = render({
      ...item,
      answers: { ...there(item.answers), body: '<img src=x>' },
      fields: [{ name: 'body', kind: 'text', value: '</textarea><script>', maxLength: 600 }],
    });
    expect(html).toContain(words.item.customerWrote);
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
  });

  it('says so when it answers a picture or a file, and shows nothing of a chat not theirs', () => {
    const item = reply(1, 'Asha');
    const answers = there(item.answers);
    expect(render({ ...item, answers: { ...answers, body: null } })).toContain(words.list.noWords);
    expect(render({ ...item, answers: null })).not.toContain(words.item.customerWrote);
  });

  it('has its words in a box, and buttons that say what happens', () => {
    const html = render(reply(1, 'Asha'));
    expect(html).toMatch(/<textarea[^>]*>Yes, it is in stock/);
    expect(buttonsOf(html)).toEqual([words.kinds.reply.reject, words.kinds.reply.approve]);
    expect(html).toContain(words.kinds.reply.happens);
  });

  it('about a visit of a project that has ended can only be left unsent (fu-visits-end)', () => {
    const html = render(reply(1, 'Asha', { visitEnded: true }));
    expect(html).toContain(en.agents.inbox.visitEnded);
    expect(buttonsOf(html)).toEqual([words.kinds.reply.reject]);
    expect(html).not.toContain('<textarea');
    // The words can still be read, to write to the customer oneself.
    expect(html).toContain('Yes, it is in stock');
  });

  it('that has left the inbox while it was open is read, with nothing to press or to type in', () => {
    const html = render(reply(1, 'Asha'), { gone: true });
    expect(html).toContain(words.list.gone);
    expect(buttonsOf(html)).toEqual([]);
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });
});

describe('a suggestion the assistant could not carry out by itself (AU1)', () => {
  it('says what stopped it, in the catalogue’s words', () => {
    const html = render(suggestion(1, 'Asha', { refusalReason: 'forbidden' }));
    expect(html).toContain(words.item.refusedEarlier);
    expect(html).toContain(en.errors.forbidden.replaceAll("'", '&#x27;'));
    expect(render(suggestion(1, 'Asha'))).not.toContain(words.item.refusedEarlier);
  });
});

describe('a suggestion to act on oneself', () => {
  it('opens the record first, leaves it as the quieter button and has no box', () => {
    const html = render(suggestion(1, 'Asha', { autonomy: 'suggest' }));
    expect(buttonsOf(html)).toEqual([words.item.notNeeded]);
    expect(html).toContain(words.item.openCustomer);
    expect(html).toContain(words.item.yourself);
    expect(html).not.toContain('<input');
    expect(html).toContain('Call Asha');
  });
});

describe('what a person reads and cannot change', () => {
  it('says the customer’s details with their names', () => {
    const html = render(
      suggestion(1, 'Asha', {
        actionType: 'crm.lead.qualification.set',
        summary: [],
        fields: [],
        details: { kind: 'qualification', facts: { pumpDepthFt: 220, requiredHp: 5 } },
      }),
    );
    expect(html).toContain(words.item.willSave);
    expect(html).toContain(en.qualification.facts.pumpDepthFt);
    expect(html).toContain('220');
    expect(html).not.toContain('<input');
  });

  it('says of a late step the step, its days and who is told, also when nobody runs it', () => {
    const late = (ownerName: string | null, customerName: string | null = null) =>
      render(
        suggestion(1, null, {
          agent: 'agent:orchestrator',
          actionType: 'projects.sla.alert',
          subjectType: 'project',
          summary: [],
          fields: [],
          project: {
            projectId: '01990000-0000-7000-8000-00000000e001',
            projectNo: 'SS/P/0042',
            customerName,
            stepKey: 'site_survey',
            stepTitle: 'Site survey',
            daysLate: 3,
            ownerName,
            missing: [],
            travelMin: null,
          },
        }),
      );
    const html = late('Vikram');
    for (const said of ['SS/P/0042', 'Site survey', '3 days', 'Vikram']) {
      expect(html).toContain(said);
    }
    expect(html).not.toContain('<input');
    expect(late(null)).toContain(words.item.runsNobody);
    // The customer's name comes first, the number under it; alone, the number is the name.
    expect(html).toMatch(/<h2[^>]*>Project SS\/P\/0042<\/h2>/);
    const named = late('Vikram', 'Asha Devi');
    expect(named).toMatch(/<h2[^>]*>Asha Devi<\/h2>/);
    expect(named).toContain('Project SS/P/0042');
  });

  it('shows the one lead of a pair the viewer reads, and says why there is one', () => {
    const lead = {
      opportunityId: '01990000-0000-7000-8000-00000000f001',
      stageName: 'New',
      ownerName: null,
      createdAt: '2026-11-20T06:00:00.000Z',
    };
    const pair = (leads: (typeof lead)[]) =>
      render(
        suggestion(1, 'Asha', {
          agent: 'agent:triage',
          actionType: 'crm.duplicate.suggest',
          summary: [],
          fields: [],
          details: { kind: 'same_enquiry', leads },
        }),
      );
    expect(pair([lead])).toContain(words.item.twoLeadsNote);
    const both = pair([lead, { ...lead, opportunityId: `${lead.opportunityId.slice(0, -1)}2` }]);
    expect(both).not.toContain(words.item.twoLeadsNote);
    expect(both).toContain('Lead 2');
  });
});

describe('an enquiry passed on', () => {
  it('names its consent’s channel, and Done is its one answer', () => {
    const html = render(passedOn(1, 'Asha', { consentChannel: 'whatsapp', note: 'Asked twice.' }));
    expect(html).toContain('Consent to WhatsApp messages');
    expect(html).toContain('Asked twice.');
    expect(buttonsOf(html)).toEqual([words.kinds.passed.reject]);
    expect(render(passedOn(1, 'Asha'))).not.toContain('Consent to');
  });

  it('says what stands of the lead, and never that a new enquiry is one to quote for', () => {
    const says = words.kinds.passed.says;
    const handed = (stands: 'not_called' | 'called' | 'qualified') =>
      render(
        passedOn(1, 'Asha', {
          subjectType: 'opportunity',
          details: { kind: 'handed_lead', stands },
          summary: [{ name: 'assigneeId', kind: 'person', value: 'x', label: 'Tara Lead' }],
        }),
      );
    expect(handed('not_called')).toContain(says.not_called);
    expect(handed('not_called')).toContain('Tara Lead');
    expect(handed('not_called')).toContain('It leaves the inbox once the lead is given');
    expect(handed('not_called')).not.toMatch(/quote|Lead Converter|look after/);
    expect(handed('called')).toContain(says.called);
    expect(handed('qualified')).toContain(says.qualified);
    expect(render(passedOn(1, 'Asha'))).toContain(says.customer);
    // Who may give a lead to somebody goes from here to the board where it is done.
    const lead = passedOn(1, 'Asha', { subjectType: 'opportunity' });
    expect(render(lead)).not.toContain('/leads/board');
    expect(render(lead, { givesLeads: true })).toContain(
      'href="/leads/board?company=1&amp;pipeline=farmer_pumps"',
    );
    // One whose lead the reader may not read is told as neither.
    expect(render(passedOn(1, 'Asha', { subjectType: 'opportunity' }))).toContain(says.other);
  });
});
