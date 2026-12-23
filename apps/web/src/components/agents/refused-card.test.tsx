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
  rejectSuggestion: vi.fn(),
}));

// AU1: a suggestion the agent tried to carry out on its own, which its command refused, tells the
// person deciding it so, with the reason's sentence from the catalogue.

function suggestion(refusalReason: string | null): InboxItemDto {
  return {
    id: '01990000-0000-7000-8000-00000000d001',
    entityId: 1,
    kind: 'agent_suggestion',
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    autonomy: 'needs_approval',
    subjectType: 'opportunity',
    subjectId: '01990000-0000-7000-8000-00000000d002',
    subjectName: 'Ramesh Patil',
    accountId: '01990000-0000-7000-8000-00000000d003',
    assigneeId: '01990000-0000-7000-8000-00000000d004',
    refusalReason,
    visitEnded: false,
    project: null,
    answers: null,
    summary: [],
    fields: [],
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

describe('a suggestion the agent could not carry out on its own (AU1)', () => {
  it('says the agent tried, and what stopped it, in the catalogue’s words', () => {
    const html = render(suggestion('forbidden'));
    expect(html).toContain(en.agents.inbox.refused);
    expect(html).toContain(en.errors.forbidden.replaceAll("'", '&#x27;'));
  });

  it('leaves a reply about a visit of an ended project only to be rejected, and says why (fu-visits-end)', () => {
    const reply = {
      ...suggestion(null),
      actionType: 'messaging.reply.send',
      fields: [{ name: 'body', kind: 'text', value: 'Our engineer can visit.' }],
    } as InboxItemDto;
    const open = render(reply);
    expect(open).not.toContain(en.agents.inbox.visitEnded);
    expect(open).toContain('aria-keyshortcuts="A"');
    expect(open).toContain('aria-keyshortcuts="E"');
    const ended = render({ ...reply, visitEnded: true });
    expect(ended).toContain(en.agents.inbox.visitEnded);
    expect(ended).not.toContain('aria-keyshortcuts="A"');
    expect(ended).not.toContain('aria-keyshortcuts="E"');
    expect(ended).toContain('aria-keyshortcuts="R"');
  });

  it('says nothing of it on an ordinary suggestion', () => {
    expect(render(suggestion(null))).not.toContain(en.agents.inbox.refused);
  });
});
