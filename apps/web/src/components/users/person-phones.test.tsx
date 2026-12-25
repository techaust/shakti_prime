import type { MobileDeviceDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { EmptyLines } from './person-phones';

type Emptied = NonNullable<NonNullable<MobileDeviceDto['empty']>['emptied']>;

const FORMS = 'A form that was not finished is not counted.';

/** What the office reads of a phone that said it was empty, without the time. */
function lines(changes: Emptied['changes'], photos: Emptied['photos']): string {
  const empty: MobileDeviceDto['empty'] = {
    askedAt: '2026-12-24T04:30:00.000Z',
    toldAt: '2026-12-24T05:30:00.000Z',
    emptied: { at: '2026-12-24T05:30:00.000Z', changes, photos },
    mayRecord: false,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <EmptyLines empty={empty} />
    </NextIntlClientProvider>,
  ).replace(/^<span class="block">Emptied on .+?\. (.+)<\/span>$/, '$1');
}

describe('what the office reads of an emptied phone', () => {
  it('names what went, and says what the count leaves out', () => {
    expect(lines(4, 1)).toBe(`4 changes and 1 photo that had not been sent went with it. ${FORMS}`);
    expect(lines(0, 0)).toBe(`No change or photo was waiting to be sent. ${FORMS}`);
  });

  it('never says that nothing went when the phone could not count', () => {
    expect(lines(null, null)).toBe(
      'The phone could not count what had not been sent, so work may have gone with it.',
    );
  });
});
