import type { PublicGrievanceContactDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { ICON_SIZE, OpenDownIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { GrievanceContactList } from '../privacy/grievance-contact-list';
import { LightOnPaper } from '../light-on-paper';
import { PAGE_WIDTH } from './looks';

const SECTIONS = ['collect', 'why', 'who', 'keep', 'rights', 'how', 'board', 'breach'] as const;
const COLLECT = [
  'name',
  'place',
  'business',
  'talk',
  'payments',
  'consent',
  'photos',
  'signature',
] as const;
const KEEP = ['tax', 'kyc', 'recordings', 'media', 'enquiries', 'stop', 'audit'] as const;
/** The kinds of record that leave something behind, with a sentence saying what. */
const KEEP_NOTES = ['recordings', 'media', 'stop'] as const;

type Section = (typeof SECTIONS)[number];

/**
 * The privacy notice (DP1, point 6; BLUEPRINT §7.5): what the Shakti group collects, why, who sees
 * it, how long it is kept, a person's rights and how to use them, in plain final English drawn
 * from what the system does; the text goes to the owner for the client's legal review. Its parts
 * are listed first: beside the text and in view on a page, folded on a phone by the browser's own
 * `details`. All server text and plain links, so it reads with scripts off. The officers are shown
 * once the client has named them, and the day it is in force since once the client has set one.
 */
export async function PrivacyNotice({
  contacts,
  inForceOn,
}: {
  contacts: readonly PublicGrievanceContactDto[];
  /** `WORKSHOP_DEFAULTS.privacy.noticeInForceOn`: null until the client approves the text. */
  inForceOn: string | null;
}) {
  const t = await getTranslations('privacyNotice');
  const links = (className: string) => (
    <ul>
      {SECTIONS.map((section) => (
        <li key={section}>
          <a href={`#notice-${section}`} className={className}>
            {t(`sections.${section}.heading`)}
          </a>
        </li>
      ))}
    </ul>
  );
  const paragraph = (text: ReactNode) => <p className="text-pretty">{text}</p>;

  const body = (section: Section): ReactNode => {
    switch (section) {
      case 'collect':
        return (
          <>
            <ul className="flex list-disc flex-col gap-1.5 ps-5">
              {COLLECT.map((item) => (
                <li key={item}>{t(`sections.collect.items.${item}`)}</li>
              ))}
            </ul>
            {paragraph(t('sections.collect.staff'))}
            {paragraph(
              t.rich('sections.collect.aadhaar', {
                strong: (chunks) => <strong className="font-semibold">{chunks}</strong>,
              }),
            )}
          </>
        );
      case 'keep':
        return (
          <Facts
            layout="stacked"
            items={KEEP.map((item) => {
              const note = KEEP_NOTES.find((key) => key === item);
              return {
                id: item,
                label: t(`sections.keep.items.${item}.what`),
                value: (
                  <>
                    <span className="font-medium">{t(`sections.keep.items.${item}.period`)}</span>
                    {note === undefined ? null : (
                      <span className="block">{t(`sections.keep.items.${note}.note`)}</span>
                    )}
                  </>
                ),
              };
            })}
          />
        );
      case 'how':
        return (
          <>
            {paragraph(
              t(contacts.length > 0 ? 'sections.how.withContact' : 'sections.how.withoutContact'),
            )}
            {contacts.length === 0 ? null : (
              <>
                <h3 className="text-h3 pt-2">{t('contactsHeading')}</h3>
                <GrievanceContactList
                  companies={contacts.map((contact) => ({
                    id: contact.entityId,
                    name: contact.company,
                    contact,
                  }))}
                  className="grid gap-x-8 gap-y-5 lg:grid-cols-2"
                />
              </>
            )}
          </>
        );
      default:
        return paragraph(t(`sections.${section}.body`));
    }
  };

  return (
    <div
      className={`${PAGE_WIDTH} grid gap-x-10 pt-4 pb-12 md:grid-cols-[12.5rem_minmax(0,42rem)] md:pt-10 md:pb-16 lg:grid-cols-[14.5rem_minmax(0,42rem)] lg:gap-x-18 print:block`}
    >
      <LightOnPaper />
      <nav
        aria-label={t('partsLabel')}
        className="border-border text-body-dense sticky top-6 hidden max-h-dvh self-start overflow-y-auto border-l md:block print:hidden"
      >
        {links(
          'text-text-muted hover:text-text flex min-h-9 items-center py-1.5 pl-4 -outline-offset-2',
        )}
      </nav>
      <article className="flex min-w-0 flex-col">
        <h1 className="text-display tracking-[-0.01em]">{t('title')}</h1>
        {inForceOn === null ? null : (
          <p className="text-text-muted text-body-dense mt-1.5">
            {t('inForce', { date: formatDate(inForceOn) })}
          </p>
        )}
        <p className="text-text-muted text-h3 mt-4 font-normal text-pretty">{t('intro')}</p>
        <details className="group border-border mt-5 rounded-xl border md:hidden print:hidden">
          <summary className="min-h-control-phone flex cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium [&::-webkit-details-marker]:hidden">
            {t('partsLabel')}
            <OpenDownIcon
              aria-hidden
              className={`${ICON_SIZE.inline} text-text-muted shrink-0 transition-transform group-open:rotate-180`}
            />
          </summary>
          <nav aria-label={t('partsLabel')} className="pb-2">
            {links('text-text-muted flex min-h-control-phone items-center px-4 -outline-offset-2')}
          </nav>
        </details>
        {SECTIONS.map((section) => (
          <section
            key={section}
            id={`notice-${section}`}
            aria-labelledby={`notice-${section}-heading`}
            className="flex scroll-mt-4 flex-col gap-3 pt-8"
          >
            <h2 id={`notice-${section}-heading`} className="text-h2">
              {t(`sections.${section}.heading`)}
            </h2>
            {body(section)}
          </section>
        ))}
      </article>
    </div>
  );
}
