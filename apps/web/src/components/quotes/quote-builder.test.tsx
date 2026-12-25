import type { QuoteBuilderDto, QuoteSuggestionDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { QuoteBuilder } from './quote-builder';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../actions/agents', () => ({ editSuggestion: vi.fn() }));
vi.mock('../../actions/paper-gaps', () => ({ paperGaps: vi.fn() }));
vi.mock('../../actions/press', () => ({ pressOutcome: vi.fn() }));
vi.mock('../../actions/quotes', () => ({ createQuote: vi.fn(), previewQuote: vi.fn() }));
vi.mock('../../actions/reservations', () => ({ previewLineAvailability: vi.fn() }));

// AG1: the builder opened from a Sizing & Quote suggestion under Needs approval. A suggestion whose
// lead was sized again since cannot be approved, so the builder offers the way back to the Agent
// Inbox and the lead's builder without the suggestion, never Approve these lines.

const LEAD = '01990000-0000-7000-8000-00000000e002';
const ITEM = '01990000-0000-7000-8000-00000000e010';

const builder: QuoteBuilderDto = {
  entityId: 1,
  opportunityId: LEAD,
  accountId: '01990000-0000-7000-8000-00000000e003',
  customerName: 'Ramesh Patil',
  segment: 'farmer_pumps',
  pipelineName: 'Farmer pumps',
  tierName: 'Retail',
  priceListId: '01990000-0000-7000-8000-00000000e004',
  sizing: null,
  worksContractOffered: false,
  choices: [],
  unsentQuote: null,
  today: '2026-12-02',
};

function suggestion(sizedAgain: boolean): QuoteSuggestionDto {
  return {
    itemId: '01990000-0000-7000-8000-00000000e001',
    entityId: 1,
    opportunityId: LEAD,
    accountId: builder.accountId,
    autonomy: 'needs_approval',
    scheme: 'none',
    lines: [{ itemId: ITEM, qty: '1', worksContract: false }],
    sizing: null,
    tierName: 'Retail',
    sizedAgain,
    liveQuote: false,
    preview: null,
    problem: null,
    availability: null,
  };
}

/** A sentence as the markup holds it. */
const html = (text: string) => text.replaceAll("'", '&#x27;');

function draw(form: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {form}
    </NextIntlClientProvider>,
  );
}
const render = (sizedAgain: boolean) =>
  draw(<QuoteBuilder builder={builder} suggestion={suggestion(sizedAgain)} />);

describe('the quote builder of a lead with a quote that is not sent yet', () => {
  it('says so and offers that quote, and says nothing where there is none', () => {
    const id = '01990000-0000-7000-8000-00000000e005';
    const page = draw(
      <QuoteBuilder builder={{ ...builder, unsentQuote: { id, quoteNo: 'SS/Q/2026-27/0007' } }} />,
    );
    expect(page).toContain('Quote SS/Q/2026-27/0007 for this lead is not sent yet');
    expect(page).toContain(`href="/quotes/1/${id}"`);
    expect(draw(<QuoteBuilder builder={builder} />)).not.toContain('is not sent yet');
  });
});

describe('the quote builder opened from a suggestion that needs approval', () => {
  it('sized again since, offers the way back to the Agent Inbox and a new quote', () => {
    const page = render(true);
    expect(page).toContain(html(en.quotes.builder.suggestionSizedAgain));
    expect(page).toContain(html(en.quotes.builder.suggestionSizedAgainNext));
    expect(page).toContain(`href="/inbox">${en.quotes.builder.backToInbox}</a>`);
    expect(page).toContain(
      `href="/quotes/new?company=1&amp;lead=${LEAD}">${en.quotes.builder.startNewQuote}</a>`,
    );
  });

  it('still the newest sizing, offers neither', () => {
    const page = render(false);
    expect(page).toContain(html(en.quotes.builder.suggestionApprove));
    expect(page).not.toContain(html(en.quotes.builder.suggestionSizedAgainNext));
    expect(page).not.toContain(en.quotes.builder.backToInbox);
    expect(page).not.toContain(en.quotes.builder.startNewQuote);
  });
});
