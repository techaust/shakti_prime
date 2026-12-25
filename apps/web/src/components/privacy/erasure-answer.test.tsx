import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { usePrivacyText } from './use-privacy-text';

function Kept({ record, why }: { record: string; why?: string | undefined }) {
  return <p>{usePrivacyText().kept(record, why)}</p>;
}

function words(record: string, why?: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <Kept record={record} why={why} />
    </NextIntlClientProvider>,
  )
    .replaceAll('&#x27;', "'")
    .replace(/<\/?p>/g, '');
}

describe('the answer to an erasure', () => {
  it('names all that may stay on a customer others share: sites, leads, papers and notes', () => {
    const shown = words('shared_customer');
    for (const what of ['sites', 'leads', 'papers', 'notes']) expect(shown).toContain(what);
  });

  it.each(['customer', 'sites', 'documents'] as const)(
    'says of %s that may be somebody else’s only what it is, never that an order or a project keeps it',
    (record) => {
      expect(words(record, 'may_be_others')).toBe(en.privacy.keptOthers[record]);
      expect(words(record, 'may_be_others')).not.toMatch(/order|project|warranty/);
      expect(words(record, 'tax_records')).toBe(en.privacy.kept[record]);
    },
  );
});
