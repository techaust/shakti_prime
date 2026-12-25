import type { Metadata, Route } from 'next';
import { Button, cn } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { hasGrant } from '@shakti/contracts';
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
import { FirstSteps, type FirstStepsViewer } from '../../../components/home/first-steps';
import { HomePart } from '../../../components/home/home-part';
import { Callers, TeamTargets } from '../../../components/home/lead';
import { LeavingPart } from '../../../components/home/leaving-part';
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
import { checkHref, saidAbove } from '../../../screens/home-briefing';
import { homeList } from '../../../screens/home-waiting';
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
  const reach = homeReach(viewed, principal.entityIds, principal.id, principal.permissions);
  const companies = companyNames(access);
  /** Whose first morning it may be, for the list of what a company still lacks. */
  const first: FirstStepsViewer = {
    reach,
    companies,
    mayWiden: access.entities.length > viewed.length,
    roles: viewed.map((e) => e.roleKey),
  };
  return {
    viewed,
    companies,
    first,
    held: homeSections(viewed.map((e) => e.roleKey)),
    entitiesOf: (section: HomeSection) => sectionEntities(viewed, section),
    // The stock figures answer only where the stock screens open.
    stock: reach.answers('inventory-home')
      ? homeCompanies(principal.entityIds, access.entities)
      : [],
    reach,
    managesPeople: hasGrant(principal.permissions, 'admin.users.write', 'all'),
    keepsStaffList: hasGrant(principal.permissions, 'hr.employee.write', 'all'),
  };
}
type Viewer = ReturnType<typeof viewerOf>;

const VIEW_HREF: Record<HomeView, Route> = {
  day: '/home',
  figures: '/home?view=figures',
  inventory: '/home?view=inventory',
};

/**
 * The line under the title: the day, and whose companies the page is about; and under it, for a
 * person of several roles, why some of what they do in one company opens nothing here.
 */
async function DayAndCompanies({ viewer, now }: { viewer: Viewer; now: Date }) {
  const t = await getTranslations('home.day');
  const [only, ...others] = viewer.viewed;
  const day = { weekday: weekdayName(now), date: formatDate(istDay(now)) };
  if (others.length === 0) return t('when', { ...day, company: only?.entityName ?? '' });
  const line = t('whenAll', { ...day, count: viewer.viewed.length });
  if (!viewer.reach.oneAtATime) return line;
  return (
    <>
      <span className="block">{line}</span>
      <span className="block">{t('oneAtATime')}</span>
    </>
  );
}

/** Over both columns. */
const WIDE = '@min-[46rem]:col-span-2';

/**
 * How the parts of a role's Home stand on a computer. In one column, as on a phone, they stand as
 * the page itself holds them, which is the order they are read in.
 */
const COLUMNS = {
  /** The person's own day, then what waits for them. */
  own: { day: WIDE, waits: '', main: '', side: '' },
  /** A company's day is long and much of it is others' work: what needs a decision comes first. */
  steers: { day: WIDE, waits: WIDE, main: '', side: '' },
  /**
   * What needs a team lead comes first in one column; on a computer the team's day has the room
   * above it. The last row takes what is left of the figures' height, so nothing stands apart.
   */
  lead: {
    day: `${WIDE} @min-[46rem]:order-first @min-[46rem]:row-start-1`,
    waits: '@min-[46rem]:row-start-2',
    main: '@min-[46rem]:row-start-3',
    side: '@min-[46rem]:col-start-2 @min-[46rem]:row-start-2 @min-[46rem]:row-span-2',
  },
} as const;

/** The form each role's Home takes; for a person of several roles, that of the longest day. */
const FORM: Record<DaySection, keyof typeof COLUMNS> = {
  caller: 'own',
  converter: 'own',
  lead: 'lead',
  manager: 'steers',
  executive: 'steers',
};

/**
 * The day, what waits, the main part and the figures beside it: one column where there is less
 * room, counted in the reader's own text size. Where a computer shows a part above the one before
 * it, `reading-flow` lets the keyboard follow what is seen.
 */
function Columns({
  form,
  day,
  waits,
  main,
  side,
}: {
  form: keyof typeof COLUMNS;
  day: ReactNode;
  waits: ReactNode;
  main: ReactNode;
  side: ReactNode;
}) {
  const at = COLUMNS[form];
  const parts = 'flex min-w-0 flex-col gap-8';
  const dayPart = <div className={cn('min-w-0', at.day)}>{day}</div>;
  const waitsPart = <div className={cn(parts, at.waits)}>{waits}</div>;
  const mainPart = <div className={cn(parts, 'empty:hidden', at.main)}>{main}</div>;
  return (
    <div className="@container">
      <div
        className={cn(
          'grid grid-cols-1 gap-x-9 gap-y-8 @min-[46rem]:grid-cols-[minmax(0,1fr)_20rem]',
          form === 'lead' &&
            '@min-[46rem]:grid-rows-[auto_auto_1fr] @min-[46rem]:[reading-flow:grid-order]',
        )}
      >
        {form === 'own' ? (
          <>
            {dayPart}
            {/* One column of their own, so that long figures beside them push nothing apart. */}
            <div className={parts}>
              {waitsPart}
              {mainPart}
            </div>
          </>
        ) : (
          <>
            {waitsPart}
            {dayPart}
            {mainPart}
          </>
        )}
        <aside className={cn(parts, at.side)}>{side}</aside>
      </div>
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

  const list = homeList(query, viewed);
  if (list !== undefined) {
    return (
      <Page
        width="detail"
        back={{ href: '/home', label: t('list.back') }}
        title={
          <Suspense fallback={t('list.title')}>
            <ListTitle list={list} />
          </Suspense>
        }
        description={<DayAndCompanies viewer={viewer} now={now} />}
      >
        <HomePart part="list" rows={6}>
          <WaitingRecords list={list} reach={reach} companies={companies} />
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
  const checkLinks: ComponentProps<typeof BriefingPart>['links'] = (check, entityId) =>
    checkHref(check, entityId, reach);

  const main: Record<DaySection, ReactNode> = {
    caller: null,
    converter: null,
    lead: (
      <HomePart part="callers">
        <Callers {...team} reach={reach} />
      </HomePart>
    ),
    manager: (
      <HomePart part="week">
        <WeekSoFar reach={reach} />
      </HomePart>
    ),
    executive: (
      <>
        <HomePart part="orders" rows={5}>
          <OrdersConfirmed reach={reach} />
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
          <OpenLeads reach={reach} />
        </HomePart>
        <HomePart part="people">
          <PeopleToday reach={reach} />
        </HomePart>
      </>
    ),
    executive: (
      <>
        <HomePart part="money">
          <MoneyToComeIn />
        </HomePart>
        <HomePart part="stuck">
          <LateProjects reach={reach} />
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
        <LateQueueButton reach={reach} />
      </Suspense>
    ),
  };
  const mainButton = reach.page(first, first === 'converter' ? 'converting' : 'calling')
    ? primary[first]
    : undefined;
  const setsTargets = first === 'lead' && reach.page('lead', 'targets');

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
          <BriefingPart companies={companies} links={checkLinks} />
          {steers.includes('manager') ? <ManagerPart companies={companies} /> : null}
          {steers.includes('executive') ? (
            <>
              <ExecutivePart companies={companies} reach={reach} />
              {/* RP1b: margin on jobs and project margins, beside RP1a's blocks. */}
              <MarginsPart companies={companies} reach={reach} />
            </>
          ) : null}
        </>
      ) : (
        <Columns
          form={FORM[sections.at(-1) ?? first]}
          day={
            <HomePart part="day">
              <HomeDay sections={sections} reach={reach} />
            </HomePart>
          }
          waits={
            <>
              <HomePart part="waiting" rows={4}>
                <HomeWaits
                  sections={sections}
                  reach={reach}
                  primaryHere={mainButton === undefined}
                  viewer={viewer.first}
                />
              </HomePart>
              <WhoLeft viewer={viewer} />
            </>
          }
          main={
            <>
              {steers.length === 0 ? null : (
                <HomePart part="briefing" rows={2}>
                  <BriefingPart
                    companies={companies}
                    links={checkLinks}
                    above={(check, entityId) => saidAbove(check, entityId, viewed)}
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
      )}
    </Page>
  );
}

/** Who left (`LeavingPart`): nothing on most days, so no grey shape stands in its place. */
function WhoLeft({ viewer }: { viewer: Viewer }) {
  return (
    <Suspense fallback={null}>
      <LeavingPart
        companies={viewer.companies}
        managesPeople={viewer.managesPeople}
        keepsStaffList={viewer.keepsStaffList}
      />
    </Suspense>
  );
}

/** Accounts' dealer credit and the Inventory Manager's figures, as they are until Part B. */
async function OtherRoles({ viewer, level }: { viewer: Viewer; level: 2 | 3 }) {
  const nav = await getTranslations('nav');
  const { held, companies, stock, entitiesOf, reach } = viewer;
  return (
    <>
      {held.includes('accounts') ? <AccountsPart companies={companies} reach={reach} /> : null}
      {held.includes('inventory') && stock.length > 0 ? (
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
      <WhoLeft viewer={viewer} />
      {/* Nothing on most days, so no grey shape stands in its place. */}
      <Suspense fallback={null}>
        <FirstSteps viewer={viewer.first} primary />
      </Suspense>
      <OtherRoles viewer={viewer} level={2} />
      <section aria-labelledby="home-shortcuts" className="flex flex-col gap-3">
        <h2 id="home-shortcuts" className="text-h3">
          {t('shortcutsTitle')}
        </h2>
        <div className="@container">
          <ul className="grid grid-cols-1 gap-3 @min-[34rem]:grid-cols-2 @min-[46rem]:grid-cols-3">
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
        </div>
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
