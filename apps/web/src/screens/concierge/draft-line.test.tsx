import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { EndedDraft, SuggestedDraft } from './draft-line';

vi.mock('../../actions/agents', () => ({ rejectSuggestion: vi.fn() }));
vi.mock('../../actions/concierge', () => ({ loadConciergeDraft: vi.fn() }));

// The assistant's draft under Suggest (A3's fix round, L2): a suggestion is decided in the Agent
// Inbox, where it is dismissed, so the chat shows it with the way there and no send, edit or
// discard, which would fail.

const draft = (over: { decidable: boolean; visitEnded: boolean }) => ({
  itemId: '01990000-0000-7000-8000-00000000f001',
  body: 'Thank you. How deep is your bore, in feet?',
  createdAt: '2026-11-18T06:30:00.000Z',
  ...over,
});
const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
const suggested = (visitEnded: boolean) =>
  render(<SuggestedDraft draft={draft({ decidable: false, visitEnded })} />);

describe('a draft under Suggest', () => {
  it('is shown with the way to the Agent Inbox, and nothing to send, edit or discard', () => {
    const html = suggested(false);
    expect(html).not.toContain(en.messaging.draft.visitEnded);
    expect(html).toContain('Thank you. How deep is your bore, in feet?');
    expect(html).toContain('href="/inbox"');
    expect(html).toContain('Open the Agent Inbox');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('aria-keyshortcuts');
  });

  it('says why when it is about a visit of a project that has ended (fu-visits-end)', () => {
    expect(suggested(true)).toContain(en.messaging.draft.visitEnded);
  });
});

describe('a draft that can no longer be sent', () => {
  const ended = (visitEnded: boolean) =>
    render(
      <EndedDraft
        entityId={1}
        draft={draft({ decidable: true, visitEnded })}
        onDiscarded={() => undefined}
      />,
    );

  it('says why, and offers only to set it aside', () => {
    expect(ended(true)).toContain(en.messaging.draft.visitEnded);
    expect(ended(false)).toContain(en.messaging.draft.windowClosed);
    for (const html of [ended(true), ended(false)]) {
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain(en.messaging.draft.discard);
    }
  });
});
