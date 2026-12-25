import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { SuggestionDecided } from './suggestion-decided';

vi.mock('../../actions/agents', () => ({ editSuggestion: vi.fn() }));
vi.mock('../../actions/press', () => ({ pressOutcome: vi.fn() }));

const accountId = '01990000-0000-7000-8000-00000000e002';
const quote = { id: '01990000-0000-7000-8000-00000000e005', quoteNo: 'SS/Q/2026-27/0007' };
const draw = (unsentQuote: typeof quote | null) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <SuggestionDecided builder={{ entityId: 1, accountId, unsentQuote }} itemId="item" />
    </NextIntlClientProvider>,
  );

describe('the builder of a suggestion that is decided already', () => {
  it('says so and leads to the quote that waits to be sent, and to the lead', () => {
    const page = draw(quote);
    expect(page).toContain(en.quotes.builder.suggestionDecided);
    expect(page).toContain(`href="/quotes/1/${quote.id}"`);
    expect(page).toContain(`href="/customers/${accountId}?company=1"`);
  });

  it('leads to the lead alone where no quote waits', () => {
    const page = draw(null);
    expect(page).toContain(en.quotes.builder.suggestionDecidedNext);
    expect(page).not.toContain('/quotes/1/');
    expect(page).toContain(`href="/customers/${accountId}?company=1"`);
  });
});
