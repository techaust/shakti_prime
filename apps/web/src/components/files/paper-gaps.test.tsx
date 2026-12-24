import { PAPER_GAP_PLACES } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { MissingDetails } from './paper-gaps';

vi.mock('../../actions/paper-gaps', () => ({ paperGaps: vi.fn() }));

const shown = (props: Parameters<typeof MissingDetails>[0]) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <MissingDetails {...props} />
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");

// What a paper would print without, beside the button that makes it: who sends it knows first.
describe('the details a paper lacks', () => {
  it('names the paper, each detail and the screen it is recorded on', () => {
    const page = shown({
      paper: 'proforma',
      gaps: [
        { place: 'company', names: ['GSTIN', 'bank account'] },
        { place: 'customer', names: ['Village'] },
      ],
    });
    expect(page).toContain(
      'This proforma will print without these details, which are not recorded yet:',
    );
    expect(page).toContain('In Settings, Companies: GSTIN and bank account.');
    expect(page).toContain("On the customer's page: Village.");
  });

  it('has a sentence for every place, and shows nothing when the records are complete', () => {
    const page = shown({
      paper: 'discom_pack',
      gaps: PAPER_GAP_PLACES.map((place) => ({ place, names: [`a ${place} detail`] })),
    });
    for (const place of PAPER_GAP_PLACES) expect(page).toContain(`: a ${place} detail.`);
    expect(shown({ paper: 'quote', gaps: [] })).toBe('');
  });
});
