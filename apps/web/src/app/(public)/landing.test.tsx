import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicGrievanceContactDto } from '@shakti/contracts';
import en from '../../../messages/en.json';
import LandingPage from './page';

const named = vi.hoisted((): { contacts: PublicGrievanceContactDto[] } => ({ contacts: [] }));
vi.mock('../../privacy/grievance-contacts', () => ({
  grievanceContacts: () => Promise.resolve(named.contacts),
}));
// The day's picture waits for its own words, which a plain render does not.
vi.mock('../../components/public/day-picture', () => ({ DayPicture: () => null }));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'landing') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));

const officerOf = (entityId: number): PublicGrievanceContactDto => ({
  entityId,
  company: `Company ${String(entityId)}`,
  name: `Officer ${String(entityId)}`,
  email: `privacy${String(entityId)}@company.example`,
  phone: '+919876543210',
});

/** The last part of the page as a person reads it: its heading, and each company with its lines. */
async function companies() {
  const html = renderToStaticMarkup(await LandingPage());
  const part = html.slice(html.lastIndexOf('<h2', html.indexOf(en.landing.companies.supreme)));
  const text = (piece: string | undefined) =>
    (piece ?? '').replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
  return {
    heading: text(/<h2[^>]*>(.*?)<\/h2>/.exec(part)?.[1]).trim(),
    items: [...part.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => text(m[1]).trim()),
  };
}
const { companiesHeading, companiesAnswerHeading, officerRole } = en.landing;

describe('the companies on the landing page (DP1)', () => {
  beforeEach(() => {
    named.contacts = [];
  });

  it('promises nobody while no officer is named', async () => {
    const { heading, items } = await companies();
    expect(heading).toBe(companiesHeading);
    expect(items).toEqual(Object.values(en.landing.companies));
  });

  it('says of each named officer what they are for, while one company has none', async () => {
    named.contacts = [1, 2, 4].map(officerOf);
    const { heading, items } = await companies();
    expect(heading).toBe(companiesHeading);
    expect(items[0]).toContain(`Officer 1 ${officerRole}`);
    expect(items[2]).toBe(en.landing.companies.agroSolar);
    expect(items.filter((item) => item.includes(officerRole))).toHaveLength(3);
  });

  it('says it once, in the heading, when all four are named', async () => {
    named.contacts = [1, 2, 3, 4].map(officerOf);
    const { heading, items } = await companies();
    expect(heading).toBe(companiesAnswerHeading);
    expect(items.every((item, i) => item.includes(`Officer ${String(i + 1)}`))).toBe(true);
    expect(items.join(' ')).not.toContain(officerRole);
  });
});
