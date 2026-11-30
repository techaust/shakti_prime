import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Logo } from '../../../components/brand/logo';
import { formatPhone } from '../../../screens/format';
import { grievanceContacts } from '../../../privacy/grievance-contacts';
import { incomingRequestId } from '../../../request-id';

// Read on every visit: the grievance contacts change when the client names them.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('privacyNotice');
  return { title: t('metaTitle') };
}

const SECTIONS = ['collect', 'why', 'who', 'keep', 'rights', 'how', 'board', 'breach'] as const;
const KEEP = ['tax', 'recordings', 'media', 'enquiries'] as const;

/**
 * The privacy notice (DP1, point 6; BLUEPRINT §7.5): what the Shakti group collects, why, who sees
 * it, how long it is kept, a person's rights and how to use them, in plain final English drawn
 * from what the system does; the text goes to the owner for the client's legal review. The
 * grievance officers are shown once the client has named them, and no contact block before.
 * Linked from the landing and sign-in pages; no session is read.
 */
export default async function PrivacyNoticePage() {
  const [t, app] = await Promise.all([getTranslations('privacyNotice'), getTranslations('app')]);
  const contacts = await grievanceContacts(incomingRequestId(await headers()));
  return (
    <div className="bg-bg text-text flex min-h-dvh flex-col">
      <header className="border-border border-b">
        <div className="max-w-detail mx-auto flex w-full items-center gap-3 px-4 py-4 md:px-6">
          <Link
            href="/"
            className="text-accent-text inline-flex items-center gap-3 rounded-sm font-medium"
          >
            <Logo label={app('name')} small className="size-6" />
            {t('home')}
          </Link>
        </div>
      </header>
      <main
        id="main-content"
        className="max-w-detail mx-auto flex w-full flex-col gap-6 px-4 py-8 md:px-6"
      >
        <h1 className="text-h1">{t('title')}</h1>
        <p className="max-w-prose text-pretty">{t('intro')}</p>
        {SECTIONS.map((section) => (
          <section
            key={section}
            aria-labelledby={`notice-${section}`}
            className="flex flex-col gap-2"
          >
            <h2 id={`notice-${section}`} className="text-h2">
              {t(`sections.${section}.heading`)}
            </h2>
            {section === 'keep' ? (
              <ul className="flex max-w-prose list-disc flex-col gap-1 ps-6">
                {KEEP.map((item) => (
                  <li key={item}>{t(`sections.keep.items.${item}`)}</li>
                ))}
              </ul>
            ) : section === 'how' ? (
              <p className="max-w-prose text-pretty">
                {contacts.length > 0
                  ? t('sections.how.withContact')
                  : t('sections.how.withoutContact')}
              </p>
            ) : (
              <p className="max-w-prose text-pretty">{t(`sections.${section}.body`)}</p>
            )}
            {section === 'how' && contacts.length > 0 ? (
              <section aria-labelledby="notice-contacts" className="flex flex-col gap-1">
                <h3 id="notice-contacts" className="text-h3">
                  {t('contactsHeading')}
                </h3>
                <ul className="flex flex-col gap-1">
                  {contacts.map((c) => (
                    <li key={c.entityId}>
                      {t('contactLine', {
                        company: c.company,
                        name: c.name,
                        email: c.email,
                        phone: formatPhone(c.phone),
                      })}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </section>
        ))}
      </main>
    </div>
  );
}
