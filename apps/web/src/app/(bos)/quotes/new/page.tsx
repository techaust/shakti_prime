import type { PermissionGrant } from '@shakti/contracts';
import { seesOthersSales } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { quoteSuggestion } from '../../../../actions/agents';
import { listSalespeople } from '../../../../actions/orders';
import { listQuoteLeads, loadQuoteForm } from '../../../../actions/quotes';
import { QuoteForm, SuggestionDecided } from '../../../../components/quotes/quote-form';
import { QuoteLeads } from '../../../../components/quotes/quote-leads';
import { ListFailed } from '../../../../components/sales-lists/list-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { SEARCH_MIN_CHARS } from '../../../../screens/contract-values';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { idOf, searchedFor, type AddressParams } from '../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

// Making a quote needs its own permission beside reading the lead; the title follows the page.
const BUILDER_REQUIRES: readonly PermissionGrant[] = [
  { key: 'crm.lead.read', scope: 'own' },
  { key: 'sales.quote.create', scope: 'own' },
];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(BUILDER_REQUIRES, (await getTranslations('quotes'))('builder.pageTitle'));
}

/**
 * A new quote (docs/03-roadmap-appendix/phase1.md §7.3): first who it is for, then the builder of that
 * lead, `?company=<company>&lead=<lead>`, which the lead's own page opens too. A lead the caller may
 * not read, or an address that names none rightly, shows the not-found screen. AG1:
 * `&suggestion=<inbox item>` opens it filled in with the Sizing & Quote agent's suggestion for that
 * lead, read under the caller; one that is decided already says so, with the way to the lead, and a
 * suggestion of another lead or out of the caller's inbox shows the not-found screen too.
 */
export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  const { principal, access, can } = await screenAccess(BUILDER_REQUIRES);
  const params = await searchParams;
  const t = await getTranslations('quotes');
  const back = { href: '/quotes', label: t('list.title') } as const;
  const companies = companyNames(access);

  if (['lead', 'company', 'suggestion'].every((name) => params[name] === undefined)) {
    const others = seesOthersSales(principal);
    const q = searchedFor(params);
    const ownerId = others ? idOf(params, 'by') : undefined;
    const [leads, people] = await Promise.all([
      listQuoteLeads({
        ...(q === undefined ? {} : { q }),
        ...(ownerId === undefined ? {} : { ownerId }),
      }),
      others ? listSalespeople() : undefined,
    ]);
    return (
      <Page title={t('leads.title')} description={t('leads.intro')} back={back} width="detail">
        <ListFilters
          label={t('leads.find')}
          search={{ param: 'q', label: t('leads.search'), least: SEARCH_MIN_CHARS }}
          filters={
            people?.ok === true && people.data.length > 0
              ? [
                  {
                    param: 'by',
                    label: t('leads.owner'),
                    all: t('list.anyone'),
                    options: people.data.map((p) => ({ value: p.id, label: p.name })),
                  },
                ]
              : []
          }
        />
        {leads.ok ? (
          <QuoteLeads
            leads={leads.data}
            narrowed={q !== undefined || ownerId !== undefined}
            companies={principal.entityIds.length > 1 ? companies : undefined}
            showOwner={others}
            choosesLists={can('pricing.write', 'all')}
          />
        ) : (
          <ListFailed
            title={t('leads.failedTitle')}
            detail={t('list.failedDetail')}
            failure={firstFailure(leads)}
          />
        )}
      </Page>
    );
  }

  const entityId = companyParam(params.company);
  const lead = idOf(params, 'lead');
  const itemId = idOf(params, 'suggestion');
  if (entityId === undefined || lead === undefined) notFound();
  if (params.suggestion !== undefined && itemId === undefined) notFound();
  const suggestion = itemId === undefined ? undefined : await quoteSuggestion({ entityId, itemId });
  if (
    suggestion !== undefined &&
    (suggestion.ok
      ? suggestion.data.opportunityId !== lead
      : ['inbox_item_missing', 'forbidden'].includes(suggestion.error))
  ) {
    notFound();
  }
  // Decided already: by somebody else, or by this person's own press whose answer was lost.
  const decided =
    suggestion?.ok === false && suggestion.error === 'inbox_item_transition_not_allowed';
  const suggested = suggestion?.ok === true ? suggestion.data.lines : [];
  const form = await loadQuoteForm({
    entityId,
    opportunityId: lead,
    itemIds: suggested.flatMap((line) => (line.itemId === undefined ? [] : [line.itemId])),
    kitIds: suggested.flatMap((line) => (line.kitId === undefined ? [] : [line.kitId])),
  });
  if (!form.ok && ['lead_missing', 'forbidden'].includes(form.error)) notFound();
  if (form.ok && decided && itemId !== undefined) {
    return (
      <Page title={t('builder.for', { name: form.data.customerName })} back={back} width="detail">
        <SuggestionDecided builder={form.data} itemId={itemId} />
      </Page>
    );
  }
  if (!form.ok || suggestion?.ok === false) {
    return (
      <Page title={t('builder.pageTitle')} back={back} width="detail">
        <ListFailed
          title={t('builder.failedTitle')}
          detail={t('builder.failedDetail')}
          failure={firstFailure(form, ...(suggestion === undefined ? [] : [suggestion]))}
        />
      </Page>
    );
  }
  const { customerName, pipelineName, tierName } = form.data;
  const company = companies[entityId] ?? '';
  return (
    <DrawnFor>
      <QuoteForm
        builder={form.data}
        setsLists={can('pricing.write', 'all')}
        page={{
          title: t('builder.for', { name: customerName }),
          description:
            tierName === null
              ? t('builder.aboutNoList', { work: pipelineName, company })
              : t('builder.about', { work: pipelineName, company, list: tierName }),
          back,
        }}
        {...(suggestion === undefined ? {} : { suggestion: suggestion.data })}
      />
    </DrawnFor>
  );
}
