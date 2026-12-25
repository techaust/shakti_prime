import type { QuoteLeadRowDto, QuoteLeadsDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { LeadsIcon, NeedsYouIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { customerHref } from '../../screens/customers';
import { formatCount } from '../../screens/format-count';
import { quoteBuilderHref } from '../../screens/quotes';
import { dayValues } from '../sales-lists/day';

type Gap = QuoteLeadRowDto['gaps'][number];

/** Who mends each thing a lead lacks: the person who quotes it, or an Executive. */
const EXECUTIVES_GAPS: readonly Gap[] = ['price_tier_missing', 'price_list_missing'];

/** Where the thing a lead lacks is added. */
function gapHref(gap: Gap, lead: QuoteLeadRowDto): Route {
  return gap === 'price_list_missing'
    ? '/price-master'
    : customerHref(lead.accountId, lead.entityId);
}

/**
 * The leads a new quote may be for (`/quotes/new` with no lead): those ready for one, and those that
 * lack something, each with what it lacks and the one step that adds it. Plain markup.
 */
export function QuoteLeads({
  leads,
  narrowed,
  companies,
  showOwner,
  choosesLists,
}: {
  leads: QuoteLeadsDto;
  /** A search or a person is chosen, so an empty list says that nothing matches. */
  narrowed: boolean;
  companies: Readonly<Record<number, string>> | undefined;
  /** Someone who sees only their own leads is not told that each is theirs. */
  showOwner: boolean;
  /** The caller may choose a customer's price list and approve one. */
  choosesLists: boolean;
}) {
  const t = useTranslations('quotes.leads');
  if (leads.ready.length === 0 && leads.missing.length === 0) {
    return (
      <EmptyState
        title={t(narrowed ? 'nothingTitle' : 'emptyTitle')}
        message={t(narrowed ? 'nothingDetail' : 'emptyDetail')}
        {...(narrowed
          ? {}
          : {
              action: (
                <Button asChild variant="secondary">
                  <Link href="/leads">{t('openLeads')}</Link>
                </Button>
              ),
            })}
      />
    );
  }
  const title = (lead: QuoteLeadRowDto) =>
    lead.village === null
      ? lead.customerName
      : t('namePlace', { name: lead.customerName, place: lead.village });
  const about = (lead: QuoteLeadRowDto) =>
    [
      lead.pipelineName,
      ...(showOwner && lead.ownerName !== null ? [t('with', { name: lead.ownerName })] : []),
      ...(companies === undefined ? [] : [companies[lead.entityId] ?? '']),
    ].join(', ');
  /** What it is sized as and when, and the list its prices come from. */
  const quoted = ({ size, tierName }: QuoteLeadRowDto) =>
    size === null && tierName === null ? null : (
      <span className="block">
        {size === null
          ? null
          : t.rich(size.hp !== null ? 'sizedHp' : size.kwp !== null ? 'sizedKwp' : 'sizedOn', {
              ...dayValues(size.at),
              size: formatCount(size.hp ?? size.kwp ?? 0),
            })}
        {size !== null && tierName !== null ? ' ' : null}
        {tierName === null ? null : t('list', { list: tierName })}
      </span>
    );
  return (
    <div className="flex flex-col gap-7">
      <Section title={t('ready')} note={formatCount(leads.ready.length)}>
        {leads.ready.length === 0 ? (
          <p className="text-text-muted py-2">{t('noneReady')}</p>
        ) : (
          <TodoList label={t('ready')}>
            {leads.ready.map((lead) => (
              <TodoItem
                key={lead.opportunityId}
                icon={<LeadsIcon />}
                title={title(lead)}
                detail={
                  <>
                    {about(lead)}
                    {quoted(lead)}
                  </>
                }
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link
                      href={quoteBuilderHref(lead.entityId, lead.opportunityId)}
                      aria-label={t('makeQuoteFor', { name: lead.customerName })}
                    >
                      {t('makeQuote')}
                    </Link>
                  </Button>
                }
              />
            ))}
          </TodoList>
        )}
      </Section>
      {leads.missing.length === 0 ? null : (
        <Section title={t('missing')} note={formatCount(leads.missing.length)}>
          <TodoList label={t('missing')}>
            {leads.missing.map((lead) => {
              const first = lead.gaps[0];
              const theirs =
                first !== undefined && EXECUTIVES_GAPS.includes(first) && !choosesLists;
              return (
                <TodoItem
                  key={lead.opportunityId}
                  icon={<NeedsYouIcon />}
                  title={title(lead)}
                  detail={
                    <>
                      {lead.gaps.map((gap) => t(`gaps.${gap}.what`)).join(' ')}
                      <span className="block">{about(lead)}</span>
                      {quoted(lead)}
                    </>
                  }
                  {...(first === undefined
                    ? {}
                    : {
                        action: theirs ? (
                          <span className="text-text-muted text-body-dense">
                            {t(`gaps.${first}.who`)}
                          </span>
                        ) : (
                          <Button asChild variant="secondary" size="sm">
                            <Link
                              href={gapHref(first, lead)}
                              aria-label={t('stepFor', {
                                step: t(`gaps.${first}.step`),
                                name: lead.customerName,
                              })}
                            >
                              {t(`gaps.${first}.step`)}
                            </Link>
                          </Button>
                        ),
                      })}
                />
              );
            })}
          </TodoList>
        </Section>
      )}
      {leads.more ? <p className="text-text-muted">{t('more')}</p> : null}
    </div>
  );
}
