import type { VisitsToComeDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { VisitsToComeLine, VisitsToComeSentence, type VisitsToCome } from './visits-to-come';

vi.mock('../../actions/schedule', () => ({ visitCancelCheck: vi.fn(), visitsToCome: vi.fn() }));

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
const said = (seen: VisitsToComeDto | null) => wrap(<VisitsToComeSentence seen={seen} />);
const line = (visits: VisitsToCome) =>
  wrap(<VisitsToComeLine visits={visits} project={{ entityId: 1, projectId: 'p' }} />);

describe('what the question before a project’s end says of its visits', () => {
  it.each<[string, VisitsToComeDto | null, string]>([
    ['none', { toCome: 0, told: 0 }, 'The project has no visits still to come.'],
    [
      'one, confirmed',
      { toCome: 1, told: 1 },
      'The one visit still to come is cancelled. It is confirmed, and the people of that visit who can sign in are told.',
    ],
    [
      'one, not confirmed',
      { toCome: 1, told: 0 },
      'The one visit still to come is cancelled. It is not confirmed, so nobody is told.',
    ],
    [
      'several, all confirmed',
      { toCome: 3, told: 3 },
      'The 3 visits still to come are cancelled. All are confirmed, and the people of those visits who can sign in are told.',
    ],
    [
      'several, none confirmed',
      { toCome: 2, told: 0 },
      'The 2 visits still to come are cancelled. None is confirmed, so nobody is told.',
    ],
    [
      'several, one confirmed',
      { toCome: 3, told: 1 },
      'The 3 visits still to come are cancelled. One is confirmed, and the people of that visit who can sign in are told.',
    ],
    [
      'several, some confirmed',
      { toCome: 4, told: 2 },
      'The 4 visits still to come are cancelled. 2 are confirmed, and the people of those visits who can sign in are told.',
    ],
    [
      'a number that could not be read',
      null,
      'Visits still to come are cancelled, and the people of the confirmed ones who can sign in are told.',
    ],
  ])('%s', (_name, seen, sentence) => {
    expect(said(seen)).toBe(sentence);
  });

  it('shows no number while it is read, the last one neither', () => {
    const html = line({ seen: { toCome: 2, told: 2 }, reading: true, failure: undefined });
    expect(html).toContain('Checking which visits are still to come.');
    expect(html).not.toContain('2 visits');
  });

  it('says what happens without a number when it cannot be read, of the customer too', () => {
    const html = line({
      seen: null,
      reading: false,
      failure: { error: 'internal', attempt: 1 },
    });
    expect(html).toContain('Visits still to come are cancelled');
    expect(html).toContain(en.projects.customerTold.unknown);
  });
});
