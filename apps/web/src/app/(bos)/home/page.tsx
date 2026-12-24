import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listTeamQueues } from '../../../actions/calling';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import {
  homeAgents,
  homeBriefing,
  homeCaller,
  homeCash,
  homeCredit,
  homePipeline,
  homeResponseTimes,
  homeSales,
  homeSalesBySegment,
  homeSlas,
  // RP1b
  homeMargins,
} from '../../../actions/home';
import { listLeftSignIns, listNightClosed } from '../../../actions/hr';
import { myProgress, teamProgress } from '../../../actions/targets';
import {
  AccountsSection,
  CallerSection,
  ExecutiveSection,
  LeadSection,
  ManagerSection,
} from '../../../components/home/sections';
import {
  AgentsBlock,
  CashBlock,
  SalesBySegmentBlock,
  ServiceBlock,
} from '../../../components/home/report-sections';
import { BriefingCard } from '../../../components/home/briefing-card';
import { MarginsBlock } from '../../../components/home/margins';
import { ClosedLastNight } from '../../../components/leaving/closed-last-night';
import { LeftSignIns } from '../../../components/leaving/left-sign-ins';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import type { RoleNameKey } from '../../../i18n/types';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { TARGET_METRICS } from '../../../screens/contract-values';
import {
  hasInventoryTab,
  homeSections,
  periodParam,
  sectionEntities,
  type HomeSection,
} from '../../../screens/home';
// H4: the Inventory home's figures, as a section and as a view.
import { InventoryHome } from '../../../components/inventory/home';
import { HomeTabs } from '../../../components/inventory/home-tabs';
import { homeCompanies, homeView } from '../../../screens/inventory-home';
import { isInTeam } from '../../../screens/in-team';
import { visibleNav } from '../../../screens/menu-access';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('home'), (await getTranslations('auth.home'))('title'));
}

type Companies = Record<number, string>;

/** The caller's queue and targets; a failed read shows its sentence in the section's place. */
async function CallerPart({ companies, inTeam }: { companies: Companies; inTeam: boolean }) {
  const [queue, progress] = await Promise.all([homeCaller(), myProgress()]);
  if (!queue.ok || !progress.ok) return <FailureMessage failure={firstFailure(queue, progress)} />;
  return (
    <CallerSection
      queue={queue.data}
      progress={progress.data}
      companies={companies}
      inTeam={inTeam}
    />
  );
}

/**
 * The team lead's team progress, leaderboard and queues, one company at a time: a team is the
 * lead's team in one company, so each read acts in that company.
 */
async function LeadPart({
  companies,
  entityIds,
  period,
  metric,
}: {
  companies: Companies;
  entityIds: readonly number[];
  period: ReturnType<typeof periodParam>;
  metric: (typeof TARGET_METRICS)[number];
}) {
  const results = await Promise.all(
    entityIds.map(async (entityId) => ({
      teams: await teamProgress({ entityId, period, metric }),
      queues: await listTeamQueues({ entityId }),
    })),
  );
  const failed = firstFailure(...results.flatMap((r) => [r.teams, r.queues]));
  if (failed !== undefined) return <FailureMessage failure={failed} />;
  return (
    <LeadSection
      teams={results.flatMap((r) => (r.teams.ok ? r.teams.data : []))}
      queues={results.flatMap((r) => (r.queues.ok ? r.queues.data : []))}
      period={period}
      metric={metric}
      companies={companies}
    />
  );
}

/** The General Manager's first-call response times, what waits on the team, and the pipeline. */
async function ManagerPart({ companies }: { companies: Companies }) {
  const [response, pipelines, slas] = await Promise.all([
    homeResponseTimes(),
    homePipeline('manager'),
    homeSlas(),
  ]);
  if (!response.ok || !pipelines.ok) {
    return <FailureMessage failure={firstFailure(response, pipelines)} />;
  }
  return (
    <>
      <ManagerSection response={response.data} pipelines={pipelines.data} companies={companies} />
      {slas.ok ? (
        <ServiceBlock
          slas={slas.data}
          companies={companies}
          reservationDays={WORKSHOP_DEFAULTS.stock.reservationReminderDays}
          overdueDays={WORKSHOP_DEFAULTS.procurement.overdueAfterDays}
        />
      ) : (
        <FailureMessage failure={firstFailure(slas)} />
      )}
    </>
  );
}

/**
 * AG3: the Chief of Staff's morning card, at the top of the Executive's and the General Manager's
 * sections; each check links to its list where the person's menu opens it.
 */
async function BriefingPart({
  companies,
  links,
}: {
  companies: Companies;
  links: React.ComponentProps<typeof BriefingCard>['links'];
}) {
  const cards = await homeBriefing();
  if (!cards.ok) return <FailureMessage failure={firstFailure(cards)} />;
  return cards.data.length === 0 ? null : (
    <BriefingCard cards={cards.data} companies={companies} links={links} />
  );
}

/**
 * Who left and can still sign in, for whoever manages people, and whose sign-in the last night
 * closed, for them and for HR (docs/03-roadmap-appendix/phase5.md §6.4). Nothing on most days.
 */
async function LeavingPart({
  companies,
  managesPeople,
  keepsStaffList,
}: {
  companies: Companies;
  managesPeople: boolean;
  keepsStaffList: boolean;
}) {
  const [left, closed] = await Promise.all([
    managesPeople ? listLeftSignIns() : undefined,
    listNightClosed(),
  ]);
  return (
    <>
      {left === undefined ? null : left.ok ? (
        <LeftSignIns left={left.data} companies={companies} />
      ) : (
        <FailureMessage failure={firstFailure(left)} />
      )}
      {closed.ok ? (
        <ClosedLastNight
          closed={closed.data}
          companies={companies}
          canPutBack={keepsStaffList}
          canOpen={managesPeople}
        />
      ) : (
        <FailureMessage failure={firstFailure(closed)} />
      )}
    </>
  );
}

/** Each check's list, by its menu entry (`nav.ts`). */
const CHECK_LISTS = {
  leads_unassigned: 'leads',
  quotes_expiring: 'quotes',
  orders_credit_held: 'orders',
  eway_lapsing: 'inventory-dispatch',
  vouchers_waiting: 'reconciliation',
} as const;

/** Accounts' dealer credit. */
async function AccountsPart({ companies }: { companies: Companies }) {
  const credit = await homeCredit();
  if (!credit.ok) return <FailureMessage failure={firstFailure(credit)} />;
  return <AccountsSection credit={credit.data} companies={companies} />;
}

/**
 * The Executive's quotes, orders and pipeline, then sales by business line, money to come in and
 * the agents (RP1a); each of the last three shows its own failure in its place, and is left out
 * where the person holds its grant in no company.
 */
async function ExecutivePart({ companies }: { companies: Companies }) {
  const [sales, pipelines, segments, cash, agents] = await Promise.all([
    homeSales(),
    homePipeline('executive'),
    homeSalesBySegment(),
    homeCash(),
    homeAgents(),
  ]);
  if (!sales.ok || !pipelines.ok) {
    return <FailureMessage failure={firstFailure(sales, pipelines)} />;
  }
  return (
    <>
      <ExecutiveSection sales={sales.data} pipelines={pipelines.data} companies={companies} />
      {/* A block whose grant the person holds in no company is left out (null). */}
      {!segments.ok ? (
        <FailureMessage failure={firstFailure(segments)} />
      ) : segments.data === null ? null : (
        <SalesBySegmentBlock sales={segments.data} companies={companies} />
      )}
      {!cash.ok ? (
        <FailureMessage failure={firstFailure(cash)} />
      ) : cash.data === null ? null : (
        <CashBlock cash={cash.data} companies={companies} />
      )}
      {!agents.ok ? (
        <FailureMessage failure={firstFailure(agents)} />
      ) : agents.data === null ? null : (
        <AgentsBlock agents={agents.data} companies={companies} />
      )}
    </>
  );
}

/**
 * RP1b: the Executive's margin on jobs and project margins, only where the person holds
 * `finance.cost.read` and `finance.read` (null leaves the part out: no tile and no refusal).
 */
async function MarginsPart({ companies }: { companies: Companies }) {
  const margins = await homeMargins();
  if (!margins.ok) return <FailureMessage failure={firstFailure(margins)} />;
  if (margins.data === null) return null;
  return <MarginsBlock margins={margins.data} companies={companies} />;
}

/**
 * The landing inside the shell: who you are, in which role and company, what your role works on
 * (the caller's queue and targets, the team lead's team, the General Manager's and Executive's
 * overview, Accounts' dealer credit; docs/03-roadmap-appendix/phase1.md §9) and a shortcut to every
 * screen your grants open (the same list as the sidebar). A person with several roles sees the
 * sections of each. The theme and the password change live on the profile screen.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('home'));
  const query = await searchParams;
  const t = await getTranslations('home');
  const auth = await getTranslations('auth.home');
  const nav = await getTranslations('nav');
  const roles = await getTranslations('roles');
  const inventoryWords = await getTranslations('inventoryHome');
  const active =
    principal.entityIds.length === 1
      ? access.entities.find((e) => e.entityId === principal.entityIds[0])
      : undefined;
  const shortcuts = visibleNav(principal.permissions).filter((item) => item.id !== 'home');
  const companies = companyNames(access);
  const viewed = access.entities.filter((e) => principal.entityIds.includes(e.entityId));
  const held = homeSections(viewed.map((e) => e.roleKey));
  const entitiesOf = (section: HomeSection) => sectionEntities(viewed, section);
  const period = periodParam(query.period);
  const metricParam = typeof query.metric === 'string' ? query.metric : undefined;
  const metric = TARGET_METRICS.find((m) => m === metricParam) ?? 'calls';
  // H4: the companies where the person reads stock, for the Inventory section and view.
  const stockCompanies = homeCompanies(principal.entityIds, access.entities);
  const inventoryHome = (entityIds: readonly number[]) => (
    <InventoryHome
      companies={stockCompanies.filter((c) => entityIds.includes(c.entityId))}
      noMovementDays={WORKSHOP_DEFAULTS.stock.noMovementDays}
      headingLevel={3}
    />
  );
  const tabs = hasInventoryTab(held, stockCompanies.length);
  const view = tabs ? homeView(query.view) : 'own';
  // AG3: the morning card shows once, before the first of the Executive's and the Manager's parts.
  const briefingAt = held.find((s) => s === 'executive' || s === 'manager');
  const managesPeople = can('admin.users.write', 'all');
  const keepsStaffList = can('hr.employee.write', 'all');
  const links: Partial<Record<keyof typeof CHECK_LISTS, Route>> = {};
  for (const [check, id] of Object.entries(CHECK_LISTS) as [keyof typeof CHECK_LISTS, string][]) {
    const item = shortcuts.find((s) => s.id === id);
    if (item !== undefined) links[check] = item.href;
  }
  const part: Record<HomeSection, React.ReactNode> = {
    caller: <CallerPart companies={companies} inTeam={isInTeam(principal, principal.entityIds)} />,
    lead: (
      <LeadPart
        companies={companies}
        entityIds={entitiesOf('lead')}
        period={period}
        metric={metric}
      />
    ),
    manager: <ManagerPart companies={companies} />,
    accounts: <AccountsPart companies={companies} />,
    executive: (
      <>
        <ExecutivePart companies={companies} />
        {/* RP1b: margin on jobs and project margins, beside RP1a's blocks. */}
        <MarginsPart companies={companies} />
      </>
    ),
    inventory: (
      <section aria-labelledby="home-inventory" className="flex flex-col gap-3">
        <h2 id="home-inventory" className="text-h3">
          {nav('inventoryHome')}
        </h2>
        {inventoryHome(entitiesOf('inventory'))}
      </section>
    ),
  };
  return (
    <Page
      width="detail"
      title={t('greeting', { name: access.name })}
      description={
        <>
          {/* A signed-in person always holds a staff role; agents never sign in here. */}
          <span className="block">
            {auth('role', { role: roles(principal.roleKey as RoleNameKey) })}
          </span>
          <span className="block">
            {active === undefined
              ? t('allCompanies')
              : t('company', { company: active.entityName })}
          </span>
        </>
      }
    >
      {tabs ? (
        <HomeTabs
          current={view}
          label={inventoryWords('views')}
          own={inventoryWords('ownView')}
          inventory={inventoryWords('inventoryView')}
        />
      ) : null}
      {managesPeople || keepsStaffList ? (
        <LeavingPart
          companies={companies}
          managesPeople={managesPeople}
          keepsStaffList={keepsStaffList}
        />
      ) : null}
      {/* H4: the Inventory view reads only its own figures, in place of the person's sections. */}
      {view === 'inventory'
        ? inventoryHome(stockCompanies.map((c) => c.entityId))
        : held.map((section) => (
            <div key={section} className="flex flex-col gap-6">
              {section === briefingAt ? <BriefingPart companies={companies} links={links} /> : null}
              {part[section]}
            </div>
          ))}
      <section aria-labelledby="home-shortcuts" className="flex flex-col gap-3">
        <h2 id="home-shortcuts" className="text-h3">
          {t('shortcutsTitle')}
        </h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="bg-surface border-border hover:border-border-strong hover:bg-surface-2 flex h-full items-start gap-3 rounded-lg border p-4 transition-colors duration-(--motion-fast) ease-out"
                >
                  <span
                    aria-hidden
                    className="bg-accent-soft text-accent inline-flex size-8 shrink-0 items-center justify-center rounded-md"
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold">{nav(item.label)}</span>
                    <span className="text-text-muted text-sm">
                      {t(`hint.${item.label as Exclude<typeof item.label, 'home'>}`)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
}
