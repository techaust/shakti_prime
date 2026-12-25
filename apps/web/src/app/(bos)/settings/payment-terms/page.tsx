import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listPaymentTerms } from '../../../../actions/finance';
import { CompanyTabs } from '../../../../components/companies/company-tabs';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { PaymentTermsScreen } from '../../../../components/finance/payment-terms-screen';
import { TermsEditor } from '../../../../components/finance/terms-form';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyOnPage } from '../../../../screens/company-page';
import { SEGMENTS } from '../../../../screens/contract-values';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-payment-terms'),
    (await getTranslations('finance'))('terms.title'),
  );
}

/**
 * Settings › Payment terms (`finance.payment.write` for every company, docs/03-roadmap-appendix/
 * phase5.md §6.1, question 6 (a)): each company's terms per kind of order; with `?edit=terms` the
 * form of a new version, which orders confirmed afterwards follow.
 */
export default async function PaymentTermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-payment-terms'));
  const { company: asked, line: askedLine, edit } = await searchParams;
  const { company, companies } = companyOnPage(screen, asked);
  const line = SEGMENTS.find((segment) => segment === askedLine) ?? SEGMENTS[0];
  const terms = await listPaymentTerms({ entityId: company.id });
  if (!terms.ok) {
    const t = await getTranslations('finance');
    return (
      <Page
        title={t('terms.title')}
        description={t('terms.description')}
        width="detail"
        tabs={
          <CompanyTabs
            companies={companies}
            current={company.id}
            hrefFor={(id) => `/settings/payment-terms?company=${String(id)}&line=${line}`}
          />
        }
      >
        <ReadFailed failure={firstFailure(terms)} />
      </Page>
    );
  }
  if (edit === 'terms') {
    const current = terms.data.templates.find((version) => version.segment === line);
    return (
      <DrawnFor>
        <TermsEditor
          company={company}
          segment={line}
          initial={current?.steps ?? terms.data.defaultSteps}
        />
      </DrawnFor>
    );
  }
  return (
    <DrawnFor>
      <PaymentTermsScreen
        key={company.id}
        company={company}
        companies={companies}
        terms={terms.data}
        initialLine={line}
      />
    </DrawnFor>
  );
}
