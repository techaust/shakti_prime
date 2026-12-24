import { hasGrant } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listHubs } from '../../../../../actions/inventory';
import { listVendors } from '../../../../../actions/procurement';
import { listCustomerProducts, readClaimLog } from '../../../../../actions/return-work';
import { getWarrantyClaim, readWarrantyClaimCosts } from '../../../../../actions/warranty';
import {
  ClaimAside,
  ClaimBadge,
  ClaimBand,
  ClaimLog,
  ClaimSteps,
} from '../../../../../components/inventory/claim-record';
import { ClaimMore, ClaimPlace, ClaimTasks } from '../../../../../components/inventory/claim-tasks';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam, customerHref } from '../../../../../screens/customers';
import { withQuery } from '../../../../../screens/grown-list';
import { firstFailure } from '../../../../../screens/result';
import {
  ACT_OF,
  CLAIM_ACTS,
  CLAIMS_PATH,
  claimTab,
  claimWait,
  mayAct,
} from '../../../../../screens/warranty';
import { grantsIn } from '../../dispatch/read';
import { stockCompanies } from '../../returns/companies';
import { claimRights } from '../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-warranty'),
    (await getTranslations('warranty'))('title'),
  );
}

/**
 * A warranty claim (docs/03-roadmap-appendix/phase3.md §7.5): the customer, the one thing it waits
 * for with its button, its steps, what is wrong, what happened so far and the product. `?company=`
 * names its company; without it the claim is looked for in the companies the person reads stock in,
 * and one they may not read shows the not-found screen. The costs are read only for a holder of
 * `finance.cost.read`; what a form chooses from, only for whoever takes that step.
 */
export default async function WarrantyClaimPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-warranty'));
  const { id } = await params;
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const asked = companyParam(query.company);
  if (!UUID.test(id) || (asked !== undefined && !(asked in companies))) notFound();
  let result: Awaited<ReturnType<typeof getWarrantyClaim>> | undefined;
  for (const entityId of asked === undefined ? Object.keys(companies).map(Number) : [asked]) {
    result = await getWarrantyClaim({ entityId, claimId: id });
    if (result.ok || result.error !== 'warranty_claim_missing') break;
  }
  if (result === undefined || (!result.ok && result.error === 'warranty_claim_missing')) {
    notFound();
  }
  const t = await getTranslations('warranty');
  if (!result.ok) {
    return (
      <Page title={t('title')} back={{ href: CLAIMS_PATH, label: t('title') }}>
        <ReadFailed
          title={t('record.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const claim = result.data;
  const { entityId } = claim;
  const grants = grantsIn(principal, access, entityId);
  const rights = claimRights(grants);
  const wait = claimWait(claim.state);
  const act = wait === undefined ? undefined : ACT_OF[wait];
  const mine = act !== undefined && mayAct(act, rights) ? act : undefined;
  const [log, costs, products, hubs, vendors] = await Promise.all([
    readClaimLog({ entityId, claimId: id }),
    hasGrant(grants, 'finance.cost.read', 'entity')
      ? readWarrantyClaimCosts({ entityId, claimId: id })
      : undefined,
    mine === 'find'
      ? listCustomerProducts({ entityId, accountId: claim.account.id })
      : undefined,
    mine === 'replace' || mine === 'send' ? listHubs({}) : undefined,
    mine === 'send' ? listVendors({ limit: 200 }) : undefined,
  ]);
  const recorded = log.ok ? log.data : undefined;
  const now = new Date();
  const customer = claim.account.name ?? t('work.customerHidden');
  const company = companyNames(access)[entityId] ?? '';
  const turnsDown =
    rights.works && (claim.state === 'raised' || claim.state === 'serial_identified');
  const start = CLAIM_ACTS.find((each) => each === query.act && each === mine);
  const place =
    claim.site === null ? null : (claim.site.village ?? t('begin.siteWithoutVillage'));

  return (
    <ClaimTasks
      claim={{
        id,
        entityId,
        claimNo: claim.claimNo,
        customer,
        itemName: claim.item?.name ?? null,
        vendor: claim.vendor?.name ?? null,
        faultyBack: claim.serial?.state === 'faulty',
        state: claim.state,
        products: products?.ok === true ? products.data.products : [],
        hubs: hubs?.ok === true ? hubs.data.hubs : [],
        vendors: vendors?.ok === true ? vendors.data.items.filter((v) => v.isActive) : [],
      }}
      start={start}
    >
      <Page
        title={customer}
        badge={<ClaimBadge claim={claim} />}
        description={
          claim.item === null
            ? t('record.about', { claim: claim.claimNo, company })
            : t('record.aboutItem', { claim: claim.claimNo, item: claim.item.name, company })
        }
        back={{
          href: withQuery(CLAIMS_PATH, { view: claimTab(claim.state) }),
          label: t('title'),
        }}
        {...(turnsDown && claim.account.name !== null
          ? {
              secondary: (
                <Button asChild variant="secondary">
                  <Link href={customerHref(claim.account.id, entityId)}>
                    {t('record.openCustomer')}
                  </Link>
                </Button>
              ),
            }
          : {})}
        {...(turnsDown
          ? { more: <ClaimMore label={t('record.more', { claim: claim.claimNo })} /> }
          : {})}
      >
        <ClaimPlace label={t('record.waits')}>
          <ClaimBand
            claim={claim}
            customer={customer}
            sentAt={recorded?.steps.find((step) => step.kind === 'sent_to_vendor')?.at}
            rights={rights}
            now={now}
          />
        </ClaimPlace>
        <ClaimSteps claim={claim} log={recorded} />
        <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-8">
            <Section title={t('record.fault')}>
              <p className="text-h3 font-normal break-words">{claim.reportedFault}</p>
              <p className="text-text-muted">
                {[customer, ...(place === null ? [] : [place])].join(', ')}
              </p>
            </Section>
            {recorded === undefined ? null : <ClaimLog claim={claim} log={recorded} now={now} />}
          </div>
          <ClaimAside
            claim={claim}
            log={recorded}
            costs={costs?.ok === true ? costs.data : undefined}
            opensOrder={hasGrant(grants, 'crm.account.read', 'own')}
          />
        </div>
      </Page>
    </ClaimTasks>
  );
}
