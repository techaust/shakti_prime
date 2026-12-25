import type { StockCountReviewLineDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { reviewItems } from '../../../screens/stock-counts';
import { ReviewItems, ReviewValue } from './review-parts';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as never }),
    ),
}));

const words = en.inventory.counts.review;
const id = (n: number) => `01990000-0000-7000-8000-00000000e0${String(n).padStart(2, '0')}`;

function line(over: Partial<StockCountReviewLineDto>): StockCountReviewLineDto {
  return {
    lineId: id(1),
    binId: id(2),
    binCode: 'CA-02',
    itemId: id(3),
    sku: 'PMP-1',
    itemName: 'Pump',
    unit: 'nos',
    serialId: id(4),
    serialNo: 'SP-004',
    expectedAtStart: '0.000',
    movedDuringCount: '0.000',
    expectedAtCount: '0.000',
    firstCount: '1.000',
    recount: null,
    counted: '1.000',
    recountOpen: false,
    variance: '1.000',
    foundFrom: null,
    value: '1250.50',
    postRefusal: null,
    ...over,
  };
}

/** The table of the differences with their value at cost, and the sum under it. */
async function render(over: Partial<StockCountReviewLineDto>, reads = true): Promise<string> {
  const items = reviewItems([line(over)]);
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await ReviewItems({ items, caption: 'Differences', asksAgain: false, value: reads })}
      {reads ? await ReviewValue({ value: '1250.50', items }) : null}
    </NextIntlClientProvider>,
  );
}

const total = words.foundElsewhere.replaceAll("'", '&#x27;');
const place = 'The records had SP-004 in bin A2, Roadside shed.';
const from = (inCount: boolean) => ({
  binCode: 'A2',
  hubCode: 'SH-1',
  hubName: 'Roadside shed',
  inCount,
});

describe('a serial the records had in another bin', () => {
  it('is named with its bin and hub, and explained by the net value when that bin was not counted', async () => {
    const away = await render({ foundFrom: from(false) });
    expect(away).toContain(place);
    expect(away).toContain(total);
    // Counted too: its own line takes it out of the old bin, so the net value needs no words.
    const counted = await render({ foundFrom: from(true) });
    expect(counted).toContain(place);
    expect(counted).not.toContain(total);
  });

  it('is named to a reader without values, who is told nothing of the total', async () => {
    const page = await render({ foundFrom: from(false), value: null }, false);
    expect(page).toContain(place);
    expect(page).not.toContain(total);
  });

  it('says nothing on any other line', async () => {
    const page = await render({});
    expect(page).toContain('SP-004');
    expect(page).not.toContain('The records had');
    expect(page).not.toContain(total);
  });
});
