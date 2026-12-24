import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Section } from '@shakti/ui/section';
import { DayPicture } from '../../components/public/day-picture';
import { LINK_IN_TEXT, linkButton, PAGE_WIDTH } from '../../components/public/looks';
// DP1: the grievance officers the client named, once named.
import { GrievanceContactList } from '../../components/privacy/grievance-contact-list';
import { grievanceContacts } from '../../privacy/grievance-contacts';

// DP1: rendered on each visit for the grievance officers, which the server keeps for five
// minutes (`grievanceContacts`), so a visit is not a database transaction.
export const dynamic = 'force-dynamic';

/**
 * The public root, for the staff of the Shakti group (docs/08-design-system.md §6): what the
 * system is, one way in beside the headline, one working day in a picture, four short parts and
 * the four companies. Written to stay true without edits: no dated words. No session is read. The
 * page adds no script of its own to the framework's, every link is a plain address, and light or
 * dark follows the device, so it reads and works with scripts off. A company's grievance officer
 * stands under its name once the client has named one, never before (DP1). The developer's credit
 * is on this page alone.
 */

/** The production address, so a shared link's preview names the real site from any environment. */
const SITE = 'https://shaktiprime.com';

/** The group's companies by their number in the database, in its order. */
const COMPANIES = [
  { id: 1, key: 'supreme' },
  { id: 2, key: 'motorPumps' },
  { id: 3, key: 'agroSolar' },
  { id: 4, key: 'rcref' },
] as const;
const PARTS = ['sell', 'deliver', 'getPaid', 'getHelp'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const [app, t] = await Promise.all([getTranslations('app'), getTranslations('landing')]);
  const title = t('metaTitle');
  const description = t('metaDescription');
  const image = {
    url: '/brand/shakti-prime-preview.jpg',
    width: 1200,
    height: 630,
    alt: t('previewAlt'),
  };
  return {
    metadataBase: new URL(SITE),
    title: { absolute: title },
    description,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      url: '/',
      siteName: app('name'),
      locale: 'en_IN',
      title,
      description,
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function LandingPage() {
  const [app, frame, t, contacts] = await Promise.all([
    getTranslations('app'),
    getTranslations('publicPages'),
    getTranslations('landing'),
    grievanceContacts(),
  ]);
  const companies = COMPANIES.map(({ id, key }) => ({
    id,
    name: t(`companies.${key}`),
    contact: contacts.find((c) => c.entityId === id),
  }));
  // The heading promises an answer for all four, so it waits for the last officer; until then a
  // named one stands under their company with what they are there for.
  const allNamed = companies.every(({ contact }) => contact !== undefined);
  return (
    <div className={`${PAGE_WIDTH} flex flex-col pt-6 pb-10 md:pt-14 md:pb-12`}>
      <section
        aria-labelledby="hero-heading"
        className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-14"
      >
        <h1 id="hero-heading" className="text-display md:text-hero tracking-[-0.02em] text-balance">
          {t('heading')}
        </h1>
        <div className="flex flex-col gap-3 lg:pt-1.5">
          <p className="text-text-muted text-h3 max-w-xl font-normal text-pretty">{t('lead')}</p>
          <Link href="/sign-in" className={`${linkButton('primary')} mt-2 px-7 sm:self-start`}>
            {app('staffSignIn')}
          </Link>
          <p className="text-text-muted text-body-dense text-pretty">{frame('inviteNote')}</p>
        </div>
      </section>

      <section
        aria-labelledby="day-heading"
        className="border-border mt-10 flex flex-col gap-5 rounded-xl border p-4 sm:p-5 md:mt-12 lg:p-8"
      >
        <div className="flex flex-col gap-0.5">
          <h2 id="day-heading" className="text-h2">
            {t('day.heading')}
          </h2>
          <p className="text-text-muted text-pretty">{t('day.body')}</p>
        </div>
        <DayPicture />
      </section>

      <div className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 md:mt-12 lg:grid-cols-4">
        {PARTS.map((part) => (
          <section key={part} aria-labelledby={`part-${part}`} className="flex flex-col gap-1">
            <h2 id={`part-${part}`} className="text-h3">
              {t(`parts.${part}.heading`)}
            </h2>
            <p className="text-text-muted text-pretty">{t(`parts.${part}.body`)}</p>
          </section>
        ))}
      </div>

      <div className="border-border mt-10 border-t pt-8 md:mt-14">
        <Section title={t(allNamed ? 'companiesAnswerHeading' : 'companiesHeading')}>
          <GrievanceContactList
            companies={companies}
            role={allNamed ? undefined : t('officerRole')}
            className="grid gap-x-8 gap-y-6 pt-2 sm:grid-cols-2 xl:grid-cols-4"
          />
        </Section>
      </div>

      <p className="text-text-muted text-body-dense mt-8">
        {t.rich('credit', {
          year: String(new Date().getFullYear()),
          // The year changes each January; the landing journey masks it (`data-year`).
          yearMark: (chunks) => <span data-year>{chunks}</span>,
          link: (chunks) => (
            <a
              href="https://techaust.com"
              translate="no"
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_IN_TEXT}
            >
              {chunks}
              <span className="sr-only">{t('newTab')}</span>
            </a>
          ),
        })}
      </p>
    </div>
  );
}
