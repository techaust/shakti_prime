import type { RecordSearchDto } from '@shakti/contracts';
import type { getTranslations } from 'next-intl/server';
import { foundEntries, type FoundEntry } from '../screens/palette';

/** What the search box shows of a record found: its name or number, and what it is. */
export interface FoundWords {
  label: string;
  hint: string;
}

type Words = Awaited<ReturnType<typeof getTranslations<'paletteFound'>>>;

/**
 * The words of each record found, by its entry's id in the box (`foundEntries()`). They are made
 * on the server with the search, so no page carries sentences only a search needs.
 */
export function foundWords(
  query: string,
  found: RecordSearchDto,
  t: Words,
): Record<string, FoundWords> {
  return Object.fromEntries(foundEntries(query, found).map((e) => [e.id, wordsOf(e, t)]));
}

function wordsOf(entry: FoundEntry, t: Words): FoundWords {
  switch (entry.kind) {
    case 'customer': {
      const { name, type, village } = entry.hit;
      return {
        label: name,
        hint: village === null ? t('customer', { type }) : t('customerIn', { type, village }),
      };
    }
    case 'quote':
      return { label: entry.hit.quoteNo, hint: t('quote', { name: entry.hit.customerName }) };
    case 'order':
      return { label: entry.hit.soNo, hint: t('order', { name: entry.hit.customerName }) };
    case 'project': {
      const { projectNo, customerName: name } = entry.hit;
      return { label: projectNo, hint: name === null ? t('project') : t('projectFor', { name }) };
    }
    case 'dispatch': {
      const { dispatchNo, challanNo, customerName } = entry.hit;
      const known =
        challanNo === null
          ? customerName === null
            ? 'none'
            : 'name'
          : customerName === null
            ? 'challan'
            : 'both';
      return {
        label: t('dispatch', { number: String(dispatchNo) }),
        hint: t('dispatchFor', { known, challan: challanNo ?? '', name: customerName ?? '' }),
      };
    }
    case 'purchaseOrder':
      return { label: entry.hit.poNo, hint: t('purchaseOrder', { name: entry.hit.vendorName }) };
    case 'vendor': {
      const { name, city } = entry.hit;
      return { label: name, hint: city === null ? t('vendor') : t('vendorIn', { city }) };
    }
    case 'serial':
      return { label: entry.hit.serialNo, hint: t('serial', { item: entry.hit.itemName }) };
    case 'staff': {
      const { name, office } = entry.hit;
      return { label: name, hint: office === null ? t('staff') : t('staffIn', { office }) };
    }
    case 'person':
      return { label: entry.hit.displayName, hint: t('person') };
  }
}
