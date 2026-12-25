import { EmptyState } from '@shakti/ui';
import { CallingIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { leadFormOptions } from '../../../../actions/crm';
import { loadCustomerHeader } from '../../../../actions/customers';
import { NewLeadForm } from '../../../../components/leads/new-lead-form';
import { FailureLater } from '../../../../components/screens/failure-later';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam, customerHref } from '../../../../screens/customers';
import { leadFormCompanies } from '../companies';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('leads-new'), (await getTranslations('leadNew'))('title'));
}

/**
 * New lead (CRM-01; docs/runs/phase7/vs-customers.md, point 11): a new customer's lead in one of the
 * companies being viewed. With several the person chooses; only companies where their role may add
 * leads are offered. `?company=` starts with that company chosen (the screen-pop opens the form for
 * its call's), `?call=` (the call's id, or one the search box makes for a number typed there) gives
 * the number its own fresh form, never one the person was typing in, and `?customer=` asks only what
 * a customer we know wants now.
 */
export default async function NewLeadPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('leads-new'));
  const t = await getTranslations('leadNew');
  const nav = await getTranslations('nav');
  const query = await searchParams;
  const asked = companyParam(query.company);
  const companies = leadFormCompanies(access.entities, principal.entityIds);
  const accountId = typeof query.customer === 'string' ? query.customer : undefined;
  if (accountId !== undefined && !UUID.test(accountId)) notFound();
  const [options, customer] = await Promise.all([
    leadFormOptions(),
    accountId === undefined
      ? undefined
      : loadCustomerHeader({ accountId, ...(asked === undefined ? {} : { entityId: asked }) }),
  ]);
  if (customer?.ok === false && customer.error === 'account_missing') notFound();
  const known = customer?.ok === true ? customer.data : undefined;
  // A customer we know is added to in the company whose page they were opened from.
  const offered =
    known === undefined ? companies : companies.filter((c) => c.id === known.entityId);
  const back =
    known === undefined
      ? { href: '/leads' as const, label: nav('leads') }
      : { href: customerHref(known.accountId, known.entityId), label: known.name };
  return (
    <Page
      title={known === undefined ? t('title') : t('titleKnown', { name: known.name })}
      description={known === undefined ? t('intro') : t('introKnown')}
      back={back}
      width="form"
      tabs={<></>}
    >
      {!options.ok || customer?.ok === false ? (
        <FailureLater
          failure={customer?.ok === false ? firstFailure(customer) : firstFailure(options)}
        />
      ) : offered.length === 0 ? (
        <EmptyState message={t('noCompany')} />
      ) : (
        <NewLeadForm
          key={typeof query.call === 'string' ? query.call : (known?.accountId ?? 'new')}
          companies={offered}
          pipelines={options.data.pipelines}
          sources={options.data.sources}
          initialEntityId={asked}
          customer={known === undefined ? undefined : { id: known.accountId, name: known.name }}
          cancelHref={back.href}
          callIcon={<CallingIcon aria-hidden />}
        />
      )}
    </Page>
  );
}
