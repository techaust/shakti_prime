import type { Metadata, Route } from 'next';
import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { HomeWaitingKind } from '@shakti/contracts';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Suspense, type ComponentProps, type ReactNode } from 'react';
import { testNow } from '../../../actions/support';
import { BriefingPart } from '../../../components/home/briefing-card';
import { HomeDay } from '../../../components/home/day';
import {
  CompaniesTable,
  LateProjects,
  MoneyToComeIn,
  OrdersConfirmed,
} from '../../../components/home/executive';
import {
  AccountsPart,
  ExecutivePart,
  ManagerPart,
  MarginsPart,
} from '../../../components/home/figures';
import { HomePart } from '../../../components/home/home-part';
import { Callers, TeamTargets } from '../../../components/home/lead';
import { ListTitle, WaitingRecords } from '../../../components/home/list';
import { OpenLeads, PeopleToday, WeekSoFar } from '../../../components/home/manager';
import { OwnTargets } from '../../../components/home/targets';
import { HomeTitle, HomeWaits, LateQueueButton } from '../../../components/home/waits';
// H4: the Inventory home's figures, as a section and as a view.
import { InventoryHome } from '../../../components/inventory/home';
import { Page } from '../../../components/shell/page';
import type { RoleNameKey } from '../../../i18n/types';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { TARGET_METRICS } from '../../../screens/contract-values';
import { companyParam } from '../../../screens/customers';
import { formatDate } from '../../../screens/format';
import {
  daySections,
  dayView,
  hasInventoryTab,
  homeSections,
  periodParam,
  sectionEntities,
  type DaySection,
  type HomeSection,
  type HomeView,
} from '../../../screens/home';
import { weekdayName } from '../../../screens/home-day';
import { homeListHref, KINDS_OF_SECTION, waitingKind } from '../../../screens/home-waiting';
import { isInTeam } from '../../../screens/in-team';
import { homeCompanies } from '../../../screens/inventory-home';
import { istDay } from '../../../screens/ist';
import { homeReach, visibleNav } from '../../../screens/menu-access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('home'), (await getTranslations('nav'))('home'));
}

type Access = Awaited<ReturnType<typeof screenAccess>>;
type Query = Record<string, string | string[] | undefined>;

/** What both forms of the page know of the person: the companies viewed and their roles there. */
function viewerOf({ principal, access }: Access) {
  const viewed = access.entities.filter((e) => principal.entityIds.includes(e.entityId));
  return {
    viewed,
    companies: companyNames(access),
    held: homeSections(viewed.map((e) => e.roleKey)),
    entitiesOf: (section: HomeSection) => sectionEntities(viewed, section),
    stock: homeCompanies(principal.entityIds, access.entities),
    reach: homeReach(viewed, principal.entityIds),
  };
}
type Viewer = ReturnType<typeof viewerOf>;

const VIEW_HREF: Record<HomeView, Route> = {
  day: '/home',
  figures: '/home?view=figures',
  inventory: '/home?view=inventory',
};

/** The menu screens behind the checks Home has no list of its own for. */
const CHECK_SCREENS = {
  quotes_expiring: 'quotes',
  eway_lapsing: 'inventory-dispatch',
  vouchers_waiting: 'reconciliation',
} as const;

/** The checks of the morning card whose records Home lists itself. */
const CHECK_KINDS = {
  leads_unassigned: 'leads_without_owner',
  orders_credit_held: 'orders_held',
} as const satisfies Record<string, HomeWaitingKind>;

/**
 * Where each check of the morning card opens: Home's own list of the same records, or the area.
 * What a line above already names and opens (`listed`) has no second link.
 */
function checkLinks(
  { permissions }: Access['principal'],
  listed: readonly HomeWaitingKind[] = [],
): ComponentProps<typeof BriefingPart>['links'] {
  const open = visibleNav(permissions);
  return (check, entityId) => {
    if (check === 'leads_unassigned' || check === 'orders_credit_held') {
      const kind = CHECK_KINDS[check];
      return listed.includes(kind) ? undefined : homeListHref(kind, { entityId });
    }
    return open.find((screen) => screen.id === CHECK_SCREENS[check])?.href;
  };
}

/** The line under the title: the day, and whose companies the page is about. */
async function DayAndCompanies({ viewer, now }: { viewer: Viewer; now: Date }) {
  const t = await getTranslations('home.day');
  const [only, ...others] = viewer.viewed;
  const day = { weekday: weekdayName(now), date: formatDate(istDay(now)) };
  return others.length === 0
    ? t('when', { ...day, company: only?.entityName ?? '' })
    : t('whenAll', { ...day, count: viewer.viewed.length });
}

/** The main part and what stands beside it: one column where there is less room. */
function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-8">{main}</div>
      <aside className="flex min-w-0 flex-col gap-8">{side}</aside>
    </div>
  );
}

/** A role's own figures, under its name when the person holds more than one. */
async function RoleHeading({ section, show }: { section: HomeSection; show: boolean }) {
  if (!show) return null;
  const t = await getTranslations('home.roles');
  return <h2 className="text-h2">{t(section)}</h2>;
}

/**
 * Home of the five roles whose page opens on the day (docs/runs/phase7/vs-home.md, Part A): a title
 * with what there is to do, the day line, what waits, and the few figures each role steers by.
 * Every part comes by itself, and one that fails leaves the others.
 */
async function DayHome({ access, query }: { access: Access; query: Query }) {
  const viewer = viewerOf(access);
  const { viewed, companies, held, entitiesOf, stock, reach } = viewer;
  const sections = daySections(held);
  const [first = 'caller'] = sections;
  const now = (await testNow()) ?? new Date();
  const t = await getTranslations('home');

  const kind = waitingKind(query.list);
  if (kind !== undefined) {
    const asked = companyParam(query.company);
    const list = {
      kind,
      entityId: viewed.some((e) => e.entityId === asked) ? asked : undefined,
      cursor: typeof query.after === 'string' && asked !== undefined ? query.after : undefined,
    };
    return (
      <Page
        width="detail"
        back={{ href: '/home', label: t('list.back') }}
        title={
          <Suspense fallback={t('list.title')}>
            <ListTitle {...list} />
          </Suspense>
        }
        description={<DayAndCompanies viewer={viewer} now={now} />}
      >
        <HomePart part="list" rows={6}>
          <WaitingRecords {...list} reach={reach} companies={companies} />
        </HomePart>
      </Page>
    );
  }

  const steers = sections.filter((s) => s === 'manager' || s === 'executive');
  const has = { figures: steers.length > 0, inventory: hasInventoryTab(held, stock.length) };
  const view = dayView(query.view, has);
  const views = (['day', 'figures', 'inventory'] as const).filter((v) => v === 'day' || has[v]);
  const period = periodParam(query.period);
  const metric = TARGET_METRICS.find((m) => m === query.metric) ?? 'calls';
  const team = { entityIds: entitiesOf('lead'), period, metric, companies };
  const several = held.length > 1;

  const main: Record<DaySection, ReactNode> = {
    caller: null,
    converter: null,
    lead: (
      <HomePart part="callers">
        <Callers {...team} />
      </HomePart>
    ),
    manager: (
      <HomePart part="week">
        <WeekSoFar />
      </HomePart>
    ),
    executive: (
      <>
        <HomePart part="orders" rows={5}>
          <OrdersConfirmed />
        </HomePart>
        <HomePart part="companies">
          <CompaniesTable companies={companies} />
        </HomePart>
      </>
    ),
  };
  const side: Record<DaySection, ReactNode> = {
    caller: (
      <HomePart part="targets" rows={2}>
        <OwnTargets
          period="day"
          entityIds={entitiesOf('caller')}
          inTeam={isInTeam(access.principal, entitiesOf('caller'))}
          companies={companies}
        />
      </HomePart>
    ),
    converter: (
      <HomePart part="targets" rows={2}>
        <OwnTargets
          period="month"
          entityIds={entitiesOf('converter')}
          inTeam={isInTeam(access.principal, entitiesOf('converter'))}
          companies={companies}
        />
      </HomePart>
    ),
    lead: (
      <HomePart part="targets" rows={4}>
        <TeamTargets {...team} />
      </HomePart>
    ),
    manager: (
      <>
        <HomePart part="open">
          <OpenLeads />
        </HomePart>
        <HomePart part="people">
          <PeopleToday />
        </HomePart>
      </>
    ),
    executive: (
      <>
        <HomePart part="money">
          <MoneyToComeIn />
        </HomePart>
        <HomePart part="stuck">
          <LateProjects />
        </HomePart>
      </>
    ),
  };

  const primary: Partial<Record<DaySection, ReactNode>> = {
    caller: (
      <Button asChild>
        <Link href="/calling">
          <CallIcon />
          {t('actions.startCalling')}
        </Link>
      </Button>
    ),
    converter: (
      <Button asChild>
        <Link href="/converting">{t('actions.openConverting')}</Link>
      </Button>
    ),
    lead: (
      <Suspense
        fallback={
          <Button asChild>
            <Link href="/calling">{t('actions.openTeam')}</Link>
          </Button>
        }
      >
        <LateQueueButton />
      </Suspense>
    ),
  };
  const opensCalls = first === 'converter' ? 'converting' : 'calling';
  const mainButton = viewed.some((e) => reach.opens(e.entityId, opensCalls))
    ? primary[first]
    : undefined;
  const setsTargets = first === 'lead' && viewed.some((e) => reach.opens(e.entityId, 'targets'));

  return (
    <Page
      width="detail"
      title={
        view === 'day' ? (
          <Suspense fallback={t('day.title')}>
            <HomeTitle section={first} />
          </Suspense>
        ) : (
          t(`views.${view}`)
        )
      }
      description={<DayAndCompanies viewer={viewer} now={now} />}
      {...(mainButton === undefined ? {} : { primary: mainButton })}
      {...(setsTargets
        ? {
            secondary: (
              <Button asChild variant="secondary">
                <Link href="/targets">{t('actions.setTargets')}</Link>
              </Button>
            ),
          }
        : {})}
      {...(views.length > 1
        ? {
            tabs: (
              <PageTabs label={t('views.label')}>
                {views.map((v) => (
                  <PageTab key={v} current={v === view} asChild>
                    <Link href={VIEW_HREF[v]}>{t(`views.${v}`)}</Link>
                  </PageTab>
                ))}
              </PageTabs>
            ),
          }
        : {})}
    >
      {view === 'inventory' ? (
        <InventoryHome
          companies={stock}
          noMovementDays={WORKSHOP_DEFAULTS.stock.noMovementDays}
          headingLevel={3}
        />
      ) : view === 'figures' ? (
        <>
          <BriefingPart companies={companies} links={checkLinks(access.principal)} />
          {steers.includes('manager') ? <ManagerPart companies={companies} /> : null}
          {steers.includes('executive') ? (
            <>
              <ExecutivePart companies={companies} />
              {/* RP1b: margin on jobs and project margins, beside RP1a's blocks. */}
              <MarginsPart companies={companies} />
            </>
          ) : null}
        </>
      ) : (
        <>
          <HomePart part="day">
            <HomeDay sections={sections} reach={reach} />
          </HomePart>
          <Columns
            main={
              <>
                <HomePart part="waiting" rows={4}>
                  <HomeWaits
                    sections={sections}
                    reach={reach}
                    primaryHere={mainButton === undefined}
                  />
                </HomePart>
                {steers.length === 0 ? null : (
                  <HomePart part="briefing" rows={2}>
                    <BriefingPart
                      companies={companies}
                      links={checkLinks(
                        access.principal,
                        sections.flatMap((s) => KINDS_OF_SECTION[s]),
                      )}
                      short
                    />
                  </HomePart>
                )}
                {sections.map((s) =>
                  main[s] === null ? null : (
                    <div key={s} className="flex min-w-0 flex-col gap-8">
                      <RoleHeading section={s} show={several} />
                      {main[s]}
                    </div>
                  ),
                )}
                <OtherRoles viewer={viewer} level={2} />
              </>
            }
            side={sections.map((s) => (
              <div key={s} className="flex min-w-0 flex-col gap-8">
                {side[s]}
              </div>
            ))}
          />
        </>
      )}
    </Page>
  );
}

/** Accounts' dealer credit and the Inventory Manager's figures, as they are until Part B. */
async function OtherRoles({ viewer, level }: { viewer: Viewer; level: 2 | 3 }) {
  const nav = await getTranslations('nav');
  const { held, companies, stock, entitiesOf } = viewer;
  return (
    <>
      {held.includes('accounts') ? <AccountsPart companies={companies} /> : null}
      {held.includes('inventory') ? (
        <section aria-labelledby="home-inventory" className="flex flex-col gap-3">
          <h2 id="home-inventory" className="text-h3">
            {nav('inventoryHome')}
          </h2>
          <InventoryHome
            companies={stock.filter((c) => entitiesOf('inventory').includes(c.entityId))}
            noMovementDays={WORKSHOP_DEFAULTS.stock.noMovementDays}
            headingLevel={level === 2 ? 3 : 2}
          />
        </section>
      ) : null}
    </>
  );
}

/**
 * Home of the roles Part B gives a day of their own (`vs-home-work`): who they are, their figures
 * if they have any, and a card for every screen their grants open, as it was.
 */
async function CardsHome({ access: screen }: { access: Access }) {
  const { principal, access } = screen;
  const viewer = viewerOf(screen);
  const t = await getTranslations('home');
  const auth = await getTranslations('auth.home');
  const nav = await getTranslations('nav');
  const roles = await getTranslations('roles');
  const active = principal.entityIds.length === 1 ? viewer.viewed[0] : undefined;
  const shortcuts = visibleNav(principal.permissions).filter((item) => item.id !== 'home');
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
      <OtherRoles viewer={viewer} level={2} />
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

/** The landing inside the shell: the day for the roles that have one, else the menu's cards. */
export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await screenAccess(navRequires('home'));
  const query = await searchParams;
  return daySections(viewerOf(access).held).length > 0 ? (
    <DayHome access={access} query={query} />
  ) : (
    <CardsHome access={access} />
  );
}
