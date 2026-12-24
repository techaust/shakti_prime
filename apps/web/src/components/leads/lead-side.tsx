'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { customerHref } from '../../screens/customers';
import { formatRupees } from '../../screens/format';
import { QUOTE_STATE_TONE, quoteHref } from '../../screens/quotes';
import { Happened } from '../calling/happened';
import { NearTime } from '../calling/near-time';
import { useSizeWords } from './size-words';

/** The lead's quotes beside its facts, each with its state in words (V5). */
function Quotes({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.side');
  const states = useTranslations('quotes.state');
  if (lead.quotes.length === 0) return null;
  return (
    <Section title={t('quotes')}>
      <ul className="flex flex-col">
        {lead.quotes.map((quote) => (
          <li
            key={quote.id}
            className="border-border flex min-w-0 flex-col gap-0.5 border-b py-2 first:pt-0 last:border-b-0"
          >
            <span className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <Link
                href={quoteHref(lead.entityId, quote.id)}
                className="text-accent-text max-md:min-h-control-phone inline-flex min-w-0 items-center font-medium break-all underline-offset-4 hover:underline"
              >
                {quote.quoteNo}
              </Link>
              <StatusBadge tone={QUOTE_STATE_TONE[quote.state]}>{states(quote.state)}</StatusBadge>
            </span>
            <span className="text-text-muted text-body-dense tabular-nums">
              {formatRupees(quote.grandTotal)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The last call or the customer's last message, with the way to everything that happened. */
export function LastContact({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.side');
  const contact = lead.lastContact;
  return (
    <Section title={t('lastContact')}>
      {contact === null ? (
        <p className="text-text-muted">{t('noContact')}</p>
      ) : (
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-medium break-words">
            {contact.kind === 'call' ? contact.outcome : t('wrote')}
          </p>
          <p className="text-text-muted break-words">
            {contact.kind === 'call' && contact.callerName !== null ? (
              <>
                {`${contact.callerName}, `}
                <NearTime value={contact.at} />
              </>
            ) : (
              <Moment value={contact.at} />
            )}
          </p>
        </div>
      )}
      <Link
        href={customerHref(lead.accountId, lead.entityId)}
        className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start font-medium underline-offset-4 hover:underline"
      >
        {t('everything')}
      </Link>
    </Section>
  );
}

/** A moment that stands alone: "Today at 09:00". */
const Moment = ({ value }: { value: string }) => (
  <span className="inline-block first-letter:uppercase">
    <NearTime value={value} />
  </span>
);

/** This lead: who has it, what it is for, and what is next, beside its size, calls and chats. */
export function LeadFacts({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.side');
  const languages = useTranslations('leads.language');
  const size = useSizeWords()(lead.size);
  return (
    <>
      <Section title={t('title')}>
        <Facts
          items={[
            {
              id: 'with',
              label: t('with'),
              value: lead.owner === null ? t('nobody') : (lead.owner.name ?? t('someone')),
            },
            {
              id: 'wants',
              label: t('wants'),
              value: size === undefined ? lead.pipelineName : `${lead.pipelineName}, ${size}`,
            },
            ...(lead.quotes.length === 0
              ? [{ id: 'quote', label: t('quote'), value: t('noQuote') }]
              : []),
            {
              id: 'nextCall',
              label: t('nextCall'),
              value:
                lead.nextCall === null ? t('noNextCall') : <Moment value={lead.nextCall.dueAt} />,
            },
            { id: 'source', label: t('source'), value: lead.source ?? t('sourceUnknown') },
            { id: 'speaks', label: t('speaks'), value: languages(lead.language) },
            {
              id: 'score',
              label: t('score'),
              value: t('scoreOf', { score: lead.score }),
              numeric: true,
            },
          ]}
        />
      </Section>
      <Quotes lead={lead} />
    </>
  );
}

/** Calling's side: whom one is about to speak to. */
export function AboutLead({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.side');
  const languages = useTranslations('leads.language');
  return (
    <Section title={t('about')}>
      <Facts
        items={[
          { id: 'speaks', label: t('speaks'), value: languages(lead.language) },
          { id: 'source', label: t('source'), value: lead.source ?? t('sourceUnknown') },
          { id: 'since', label: t('since'), value: <Moment value={lead.createdAt} /> },
          ...(lead.attempts > 0
            ? [
                {
                  id: 'tries',
                  label: t('tries'),
                  value: t('triesOf', { count: lead.attempts, max: lead.maxAttempts }),
                  numeric: true,
                },
              ]
            : []),
          {
            id: 'score',
            label: t('score'),
            value: t('scoreOf', { score: lead.score }),
            numeric: true,
          },
        ]}
      />
    </Section>
  );
}

/** The last things that happened on the lead, a call with its recording, and the way to the rest. */
export function LastThings({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.side');
  const last = lead.recentActivity.slice(0, 3);
  return (
    <Section
      title={t('lastContact')}
      link={<Link href={customerHref(lead.accountId, lead.entityId)}>{t('everything')}</Link>}
    >
      {last.length === 0 ? (
        <p className="text-text-muted">{t('noContact')}</p>
      ) : (
        <Happened label={t('lastContact')} items={last} />
      )}
    </Section>
  );
}
