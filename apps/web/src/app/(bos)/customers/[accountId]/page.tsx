import {
  hasGrant,
  TIMELINE_KINDS,
  type CustomerHeaderDto,
  type SoldProjectsDto,
  type TimelineKind,
} from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import { WaitBand } from '@shakti/ui/wait-band';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { listTimeline } from '../../../../actions/crm';
import {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from '../../../../actions/customers';
import { loadCustomerDocuments } from '../../../../actions/documents';
import { listAccountDuplicates } from '../../../../actions/duplicates';
import { listAccountLoans } from '../../../../actions/loans';
import { loadProjectPapers } from '../../../../actions/project-board';
import { accountProjects } from '../../../../actions/projects';
import type { ActionResult } from '../../../../actions/result';
import { readSoldProjects, readSoldWarranty } from '../../../../actions/sold';
import { CustomerScreen } from '../../../../components/customers/customer-screen';
import { SalesView } from '../../../../components/customers/sales-view';
import {
  CustomerDocuments,
  HistoryFilters,
  HistoryView,
  OpenView,
  PapersWanted,
  PeopleView,
} from '../../../../components/customers/views';
import { ErasureWaitsLine } from '../../../../components/privacy/erasure-waits-line';
import { AccountProjects } from '../../../../components/projects/account-projects';
import { FailureLater } from '../../../../components/screens/failure-later';
import { Page } from '../../../../components/shell/page';
import { soldGoing, SoldProjects, type SoldGoing } from '../../../../components/sold/sold-projects';
import { SoldWarranty } from '../../../../components/sold/sold-warranty';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { SEARCH_MIN_CHARS } from '../../../../screens/contract-values';
import {
  companyParam,
  customerHref,
  customerPageView,
  type CustomerPageView,
} from '../../../../screens/customers';
import { isLive } from '../../../../screens/papers';
import { pairHref } from '../../../../screens/pairs';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The rows of the history that Open now shows. */
const LAST_ROWS = 3;
/** The projects whose missing papers Papers names; each is a read of its own. */
const PROJECTS_ASKED = 3;

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** The limits of a kind of file, for the uploader to check before it sends a byte. */
function limitOf(purpose: 'consent_evidence' | 'customer_document') {
  const found = UPLOAD_LIMITS[purpose];
  if (found === undefined) throw new Error(`no upload limits for ${purpose}`);
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('customers'), (await getTranslations('customers'))('title'));
}

/**
 * A customer's page (docs/runs/phase7/vs-customers.md, point 13): one customer as a company of the
 * request deals with them, a view at a time (`?view=`), each reading its own part alone. A customer
 * the person may not read, or an address that names none, shows the not-found screen.
 */
export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Query>;
}) {
  const { access, can, principal } = await screenAccess(navRequires('customers'));
  const [{ accountId }, query] = await Promise.all([params, searchParams]);
  if (!UUID.test(accountId)) notFound();
  const asked = companyParam(query.company);
  const header = await loadCustomerHeader({
    accountId,
    ...(asked === undefined ? {} : { entityId: asked }),
  });
  if (!header.ok) {
    if (header.error === 'account_missing') notFound();
    const t = await getTranslations('customers');
    return (
      <Page title={t('title')} back={{ href: '/customers', label: t('title') }}>
        <FailureLater failure={firstFailure(header)} />
      </Page>
    );
  }
  const papers = can('documents.read', 'own');
  const wanted = customerPageView(query.view);
  const view: CustomerPageView = wanted === 'papers' && !papers ? 'open' : wanted;
  const companies = companyNames(access);
  // Whoever sold them an order answers for its project, and may claim its goods under warranty
  // (docs/runs/phase7/fu-seller-sees.md); who reads every project, or handles the claims, has those.
  const readsAllProjects = can('projects.read', 'entity');
  const handlesClaims = hasGrant(principal.permissions, 'inventory.warranty.write', 'entity');
  const sold =
    !readsAllProjects && can('projects.sold.read', 'own')
      ? await readSoldProjects(here(header.data))
      : undefined;
  const going = sold?.ok === true ? await soldGoing(sold.data.projects) : [];
  return (
    <CustomerScreen
      header={{ ...header.data, openCount: header.data.openCount + going.length }}
      view={view}
      companies={companies}
      showCompany={principal.entityIds.length > 1}
      rights={{
        papers,
        claim: handlesClaims,
        newLead: can('crm.lead.write', 'own') && can('crm.account.write', 'own'),
      }}
      proofLimit={header.data.canEdit ? limitOf('consent_evidence') : undefined}
      notice={header.data.erasureWaits ? <ErasureWaitsLine /> : undefined}
    >
      {view === 'open' ? (
        <Open
          header={header.data}
          mayCompare={can('crm.lead.merge', 'team')}
          going={going}
          readsAllProjects={readsAllProjects}
        />
      ) : view === 'orders' ? (
        <Sales
          header={header.data}
          readsProjects={can('projects.read', 'own')}
          sold={sold}
          claims={!handlesClaims && can('inventory.warranty.raise', 'own')}
        />
      ) : view === 'papers' ? (
        <Papers
          header={header.data}
          readsProjects={can('projects.read', 'own')}
          mayAsk={can('projects.write', 'own')}
        />
      ) : view === 'people' ? (
        <People header={header.data} companies={companies} />
      ) : (
        <History header={header.data} query={query} />
      )}
    </CustomerScreen>
  );
}

const here = (header: CustomerHeaderDto) => ({
  accountId: header.accountId,
  entityId: header.entityId,
});

async function Open({
  header,
  mayCompare,
  going,
  readsAllProjects,
}: {
  header: CustomerHeaderDto;
  mayCompare: boolean;
  going: readonly SoldGoing[];
  readsAllProjects: boolean;
}): Promise<ReactNode> {
  const t = await getTranslations('pairs');
  const [open, history, pairs] = await Promise.all([
    loadCustomerOpen(here(header)),
    listTimeline({ ...here(header), limit: LAST_ROWS }),
    listAccountDuplicates(here(header)),
  ]);
  if (!open.ok) return <FailureLater failure={firstFailure(open)} />;
  const [pair] = pairs.ok ? pairs.data.candidates : [];
  const other = pair?.first.accountId === header.accountId ? pair.second : pair?.first;
  return (
    <>
      {pair === undefined || other === undefined ? null : (
        <WaitBand
          tone={mayCompare ? 'you' : 'others'}
          title={t('mayBeSame', { name: other.accountName })}
          {...(mayCompare
            ? {
                action: (
                  <Button asChild variant="secondary">
                    <Link href={pairHref(pair.entityId, pair.id)}>{t('compare')}</Link>
                  </Button>
                ),
              }
            : { who: t('mayBeSameWho') })}
        />
      )}
      <OpenView
        header={header}
        view={open.data}
        history={history.ok ? history.data.items : []}
        now={new Date().toISOString()}
        sold={going}
        readsAllProjects={readsAllProjects}
      />
    </>
  );
}

async function Sales({
  header,
  readsProjects,
  sold,
  claims,
}: {
  header: CustomerHeaderDto;
  readsProjects: boolean;
  /** The projects of the orders the person sold them; read for nobody who reads every project. */
  sold: ActionResult<SoldProjectsDto> | undefined;
  /** May raise a warranty claim for the goods they sold. */
  claims: boolean;
}): Promise<ReactNode> {
  const [sales, loans, projects, warranty] = await Promise.all([
    loadCustomerSales(here(header)),
    listAccountLoans(here(header)),
    readsProjects ? accountProjects(here(header)) : undefined,
    claims ? readSoldWarranty(here(header)) : undefined,
  ]);
  if (!sales.ok) return <FailureLater failure={firstFailure(sales)} />;
  // One of theirs that they are named on stands once, with its link.
  const shown = new Set(sold?.ok === true ? sold.data.projects.map((p) => p.projectId) : []);
  const others = projects?.ok === true ? projects.data.filter((p) => !shown.has(p.id)) : [];
  return (
    <SalesView
      header={header}
      view={sales.data}
      // A reader of no loans is answered none or refused; the rest of the view stands either way.
      loans={loans.ok ? loans.data : undefined}
      projects={
        <>
          {sold === undefined ? null : (
            <SoldProjects entityId={header.entityId} answer={sold} showOrder />
          )}
          {others.length === 0 ? null : <AccountProjects projects={others} />}
          {warranty === undefined ? null : (
            <SoldWarranty entityId={header.entityId} answer={warranty} showOrder />
          )}
        </>
      }
    />
  );
}

async function Papers({
  header,
  readsProjects,
  mayAsk,
}: {
  header: CustomerHeaderDto;
  readsProjects: boolean;
  /** Writes projects, so may ask a customer for the papers of one that goes on. */
  mayAsk: boolean;
}): Promise<ReactNode> {
  const [papers, projects] = await Promise.all([
    loadCustomerDocuments(here(header)),
    readsProjects ? accountProjects(here(header)) : undefined,
  ]);
  if (!papers.ok) return <FailureLater failure={firstFailure(papers)} />;
  const live = projects?.ok === true ? projects.data.filter(isLive) : [];
  const asks = await Promise.all(
    (mayAsk ? live.slice(0, PROJECTS_ASKED) : []).map(({ entityId, id }) =>
      loadProjectPapers({ entityId, projectId: id }),
    ),
  );
  const others = live.length - asks.length;
  const t = await getTranslations('customerPage.papers');
  return (
    <>
      {asks.map((one, at) =>
        one.ok ? (
          <PapersWanted
            key={one.data.projectId}
            papers={one.data}
            projectNo={live[at]?.projectNo ?? ''}
            name={header.name}
          />
        ) : null,
      )}
      {mayAsk && others > 0 ? (
        <p className="text-text-muted">
          <Link
            href={customerHref(header.accountId, header.entityId, 'orders')}
            className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline underline-offset-4"
          >
            {t('otherProjects', { count: others })}
          </Link>
        </p>
      ) : null}
      <CustomerDocuments
        initial={papers.data}
        flow={live[0]?.flow ?? 'standard'}
        limit={limitOf('customer_document')}
      />
    </>
  );
}

async function People({
  header,
  companies,
}: {
  header: CustomerHeaderDto;
  companies: Record<number, string>;
}): Promise<ReactNode> {
  const [people, joined] = await Promise.all([
    loadCustomerPeople(here(header)),
    listAccountDuplicates(here(header)),
  ]);
  if (!people.ok) return <FailureLater failure={firstFailure(people)} />;
  return (
    <PeopleView
      header={header}
      view={people.data}
      companies={companies}
      joined={joined.ok ? joined.data : undefined}
    />
  );
}

/** The kinds the history is filtered by, as the contract groups its rows. */
const KINDS = Object.keys(TIMELINE_KINDS) as TimelineKind[];

async function History({
  header,
  query,
}: {
  header: CustomerHeaderDto;
  query: Query;
}): Promise<ReactNode> {
  const t = await getTranslations('customerPage.history');
  const kind = KINDS.find((one) => one === query.kind);
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const input = {
    ...here(header),
    ...(kind === undefined ? {} : { kind }),
    ...(q.length < SEARCH_MIN_CHARS || q.length > 100 ? {} : { q }),
  };
  const page = await listTimeline(input);
  return (
    <>
      <HistoryFilters
        label={t('filters')}
        search={{ param: 'q', label: t('find'), least: SEARCH_MIN_CHARS }}
        filters={[
          {
            param: 'kind',
            label: t('kind'),
            all: t('everything'),
            options: KINDS.map((one) => ({ value: one, label: t(`kinds.${one}`) })),
          },
        ]}
      />
      {page.ok ? (
        <HistoryView initial={page.data} input={input} />
      ) : (
        <FailureLater failure={firstFailure(page)} />
      )}
    </>
  );
}
