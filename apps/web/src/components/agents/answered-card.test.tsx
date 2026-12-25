import type { InboxItemDto } from '@shakti/contracts';
import type { FocusTargets } from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { InboxCard } from './inbox-screen';

vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  completeRoutedWork: vi.fn(),
  dismissSuggestion: vi.fn(),
  listInbox: vi.fn(),
  recheckAnsweredMessages: vi.fn(),
  rejectSuggestion: vi.fn(),
}));

// F4: a drafted reply stands beside the customer's message it answers, which is untrusted text.

function reply(answers: InboxItemDto['answers']): InboxItemDto {
  return {
    id: '01990000-0000-7000-8000-00000000d001',
    entityId: 1,
    kind: 'agent_suggestion',
    agent: 'agent:concierge',
    actionType: 'messaging.reply.send',
    autonomy: 'needs_approval',
    subjectType: 'account',
    subjectId: '01990000-0000-7000-8000-00000000d002',
    subjectName: 'Ramesh Patil',
    accountId: '01990000-0000-7000-8000-00000000d003',
    assigneeId: '01990000-0000-7000-8000-00000000d004',
    refusalReason: null,
    visitEnded: false,
    project: null,
    answers,
    summary: [],
    fields: [{ name: 'body', kind: 'text', value: 'It is in stock.', maxLength: 600 }],
    segment: null,
    note: null,
    consentChannel: null,
    createdAt: '2026-11-30T06:30:00.000Z',
  };
}

const targets = { ref: () => () => undefined } as unknown as FocusTargets<string>;

function render(item: InboxItemDto): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <InboxCard
        item={item}
        focusable
        company={undefined}
        cards={targets}
        editButtons={targets}
        decisions={{ current: new Map() }}
        onFocus={() => undefined}
        onEdit={() => undefined}
        onDecided={() => undefined}
      />
    </NextIntlClientProvider>,
  );
}

describe('a drafted reply on the Agent Inbox', () => {
  const asked = {
    threadId: '01990000-0000-7000-8000-00000000d005',
    sentAt: '2026-11-30T06:00:00.000Z',
    wroteAgainAt: null,
  };

  it('shows the message it answers as plain text, whatever the customer typed', () => {
    const html = render(reply({ ...asked, body: 'Price? <img src=x onerror=alert(1)>' }));
    expect(html).toContain(en.agents.inbox.answers);
    expect(html).toContain('Price? &lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });

  it('says so when it was a picture or a file, and shows nothing of a chat not theirs', () => {
    expect(render(reply({ ...asked, body: null }))).toContain(en.agents.inbox.answersFile);
    expect(render(reply(null))).not.toContain(en.agents.inbox.answers);
  });
});
