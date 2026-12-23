import type { DocumentQueueDto, DocumentQueueItemDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { DocumentQueue } from './document-queue';

vi.mock('../../actions/document-collection', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined }) }));

// The queue of documents waiting for a person, rendered with the catalogue: which other companies
// have papers waiting. What the filing form asks is in `e2e/document-collection.spec.ts`.
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const COMPANIES = [
  { id: 1, name: 'Company one' },
  { id: 2, name: 'Company two' },
  { id: 3, name: 'Company three' },
];
const NONE: DocumentQueueDto = {
  items: [] as DocumentQueueItemDto[],
  next: null,
  canFileSensitive: true,
};

describe('the documents waiting for a person', () => {
  it('name the other companies that have some, each leading to its own queue', () => {
    const html = render(
      <DocumentQueue
        companies={COMPANIES}
        entityId={2}
        initial={NONE}
        elsewhere={[{ id: 3, name: 'Company three', waiting: 4 }]}
      />,
    );
    expect(html).toContain('Papers are also waiting in:');
    expect(html).toMatch(/href="\/projects\/documents\?company=3"[^>]*>Company three \(4\)</);
    expect(html).not.toContain('Company one (');
    // The company of the address is the one chosen.
    expect(html).toContain('<option value="2" selected="">Company two</option>');
  });

  it('say nothing of other companies when none has any', () => {
    const html = render(
      <DocumentQueue companies={COMPANIES} entityId={1} initial={NONE} elsewhere={[]} />,
    );
    expect(html).not.toContain('Papers are also waiting in:');
  });
});
