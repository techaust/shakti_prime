import type { PermissionGrant } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { quoteSuggestion } from '../../../../actions/agents';
import { loadQuoteBuilder } from '../../../../actions/quotes';
import { QuoteBuilder } from '../../../../components/quotes/quote-builder';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam, customerHref } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Making a quote needs its own permission beside reading the lead; the title follows the page.
const BUILDER_REQUIRES: readonly PermissionGrant[] = [
  { key: 'crm.lead.read', scope: 'own' },
  { key: 'sales.quote.create', scope: 'own' },
];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(BUILDER_REQUIRES, (await getTranslations('quotes'))('builder.pageTitle'));
}

/**
 * The quote builder of one lead (docs/03-roadmap-appendix/phase1.md §7.3), opened from the lead on Account 360:
 * `?company=<company>&lead=<lead>`. A lead the caller may not read, or an address that names none,
 * shows the not-found screen. AG1: `&suggestion=<inbox item>` opens it filled in with the Sizing &
 * Quote agent's suggestion for that lead, read under the caller; a suggestion of another lead, or
 * one already decided or out of the caller's inbox, shows the not-found screen too.
 */
export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess(BUILDER_REQUIRES);
  const query = await searchParams;
  const entityId = companyParam(query.company);
  const lead = Array.isArray(query.lead) ? query.lead[0] : query.lead;
  const itemId = Array.isArray(query.suggestion) ? query.suggestion[0] : query.suggestion;
  if (entityId === undefined || lead === undefined || !UUID.test(lead)) notFound();
  if (itemId !== undefined && !UUID.test(itemId)) notFound();
  const t = await getTranslations('quotes');
  const [builder, suggestion] = await Promise.all([
    loadQuoteBuilder({ entityId, opportunityId: lead }),
    itemId === undefined ? undefined : quoteSuggestion({ entityId, itemId }),
  ]);
  if (!builder.ok && ['lead_missing', 'forbidden'].includes(builder.error)) notFound();
  if (
    suggestion !== undefined &&
    (suggestion.ok
      ? suggestion.data.opportunityId !== lead
      : ['inbox_item_missing', 'forbidden'].includes(suggestion.error))
  ) {
    notFound();
  }
  if (suggestion?.ok === false) {
    return (
      <Page title={t('builder.pageTitle')} width="detail">
        <FailureMessage failure={firstFailure(suggestion)} />
      </Page>
    );
  }
  return builder.ok ? (
    <Page
      title={t('builder.for', { name: builder.data.customerName })}
      description={t('builder.intro')}
      width="detail"
      actions={
        <Button asChild variant="secondary">
          <Link href={customerHref(builder.data.accountId, builder.data.entityId)}>
            {t('builder.back')}
          </Link>
        </Button>
      }
    >
      <QuoteBuilder
        builder={builder.data}
        {...(suggestion?.ok === true ? { suggestion: suggestion.data } : {})}
      />
    </Page>
  ) : (
    <Page title={t('builder.pageTitle')} width="detail">
      <FailureMessage failure={firstFailure(builder)} />
    </Page>
  );
}
