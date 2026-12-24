import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { usePrivacyText } from './use-privacy-text';

function Kept({ record }: { record: string }) {
  return <p>{usePrivacyText().kept(record)}</p>;
}

function words(record: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <Kept record={record} />
    </NextIntlClientProvider>,
  );
}

describe('the answer to an erasure', () => {
  it('names all that may stay on a customer others share: sites, leads, papers and notes', () => {
    const shown = words('shared_customer');
    for (const what of ['sites', 'leads', 'papers', 'notes']) expect(shown).toContain(what);
  });
});
