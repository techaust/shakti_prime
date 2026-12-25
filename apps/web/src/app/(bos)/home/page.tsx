import type { Metadata, Route } from 'next';
import { Button, cn } from '@shakti/ui';
import { AddIcon, CallIcon, VisitScheduleIcon } from '@shakti/ui/icons';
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
import { ExecutivePart, ManagerPart, MarginsPart } from '../../../components/home/figures';
import { FirstSteps, type FirstStepsViewer } from '../../../components/home/first-steps';
import { HomePart } from '../../../components/home/home-part';
import { Callers, TeamTargets } from '../../../components/home/lead';
import { LeavingPart } from '../../../components/home/leaving-part';
import { ListTitle, WaitingRecords } from '../../../components/home/list';
import { OpenLeads, PeopleToday, WeekSoFar } from '../../../components/home/manager';
import { DealersOver, WhoToAsk } from '../../../components/home/accounts';
import {
  JobNeeds,
  NextVisits,
  OpenJobButton,
  OwnWork,
} from '../../../components/home/field-engineer';
import { NotInYet } from '../../../components/home/hr';
import { NotMoving, StartPickingButton, ToPick } from '../../../components/home/inventory-manager';
import { MonthEnd } from '../../../components/home/month-end';
import { Stages, TeamToday, Tomorrow } from '../../../components/home/project-manager';
import { GoodsIn, GoodsOut, RunningLow, StockCounts } from '../../../components/home/store-manager';
import { OwnTargets } from '../../../components/home/targets';
import { HomeTitle, HomeWaits, LateQueueButton } from '../../../components/home/waits';
// H4: the Inventory home's figures, as a section and as a view.
import { InventoryHome } from '../../../components/inventory/home';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { TARGET_METRICS } from '../../../screens/contract-values';
import { formatDate } from '../../../screens/format';
import {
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
import { homeReach } from '../../../screens/menu-access';
import { bookVisitHref } from '../../../screens/visit-links';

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
    selfId: principal.id,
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
   * The day of a team, of a store or of a job: what needs the person comes first in one column; on
   * a computer the day has the room above it. The last row takes what is left of the figures'
   * height, so nothing stands apart.
   */
  lead: {
    day: `${WIDE} @min-[46rem]:order-first @min-[46rem]:row-start-1`,
    waits: '@min-[46rem]:row-start-2',
    main: '@min-[46rem]:row-start-3',
    side: '@min-[46rem]:col-start-2 @min-[46rem]:row-start-2 @min-[46rem]:row-span-2',
  },
} as const;

/** The form each role's Home takes. */
const FORM: Record<DaySection, keyof typeof COLUMNS> = {
  caller: 'own',
  converter: 'own',
  lead: 'lead',
  manager: 'steers',
  executive: 'steers',
  store: 'lead',
  inventory: 'lead',
  project: 'lead',
  field: 'lead',
  accounts: 'lead',
  hr: 'lead',
};

/** For a person of several roles, the form of the longest day among them. */
const formOf = (sections: readonly DaySection[]): keyof typeof COLUMNS =>
  (['steers', 'lead'] as const).find((form) => sections.some((s) => FORM[s] === form)) ?? 'own';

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
 * Home of every role (docs/runs/phase7/vs-home.md, Part A, and vs-home-work.md, Part B): a title
 * with what there is to do, the day line, what waits, and the few figures each role steers by.
 * Every part comes by itself, and one that fails leaves the others.
 */
async function DayHome({ access, query }: { access: Access; query: Query }) {
  const viewer = viewerOf(access);
  const { viewed, companies, held, entitiesOf, stock, reach } = viewer;
  const sections = held;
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
    store: (
      <>
        <HomePart part="goodsOut">
          <GoodsOut reach={reach} />
        </HomePart>
        <HomePart part="goodsIn">
          <GoodsIn reach={reach} />
        </HomePart>
      </>
    ),
    inventory: (
      <HomePart part="toPick" rows={5}>
        <ToPick reach={reach} />
      </HomePart>
    ),
    project: (
      <HomePart part="tomorrow">
        <Tomorrow reach={reach} />
      </HomePart>
    ),
    field: (
      <HomePart part="nextVisits">
        <NextVisits reach={reach} />
      </HomePart>
    ),
    accounts: (
      <HomePart part="whoToAsk" rows={5}>
        <WhoToAsk reach={reach} />
      </HomePart>
    ),
    hr: (
      <HomePart part="notIn">
        <NotInYet reach={reach} companies={companies} />
      </HomePart>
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
          <MoneyToComeIn section="executive" />
        </HomePart>
        <HomePart part="stuck">
          <LateProjects reach={reach} />
        </HomePart>
      </>
    ),
    store: (
      <>
        <HomePart part="runningLow">
          <RunningLow reach={reach} />
        </HomePart>
        <HomePart part="counts" rows={2}>
          <StockCounts reach={reach} />
        </HomePart>
      </>
    ),
    inventory: (
      <>
        {held.includes('store') ? null : (
          <HomePart part="runningLow">
            <RunningLow reach={reach} />
          </HomePart>
        )}
        <HomePart part="notMoving" rows={2}>
          <NotMoving reach={reach} companies={companies} />
        </HomePart>
      </>
    ),
    project: (
      <>
        <HomePart part="stages" rows={5}>
          <Stages reach={reach} />
        </HomePart>
        <HomePart part="people" rows={2}>
          <TeamToday reach={reach} />
        </HomePart>
      </>
    ),
    field: (
      <HomePart part="ownWork">
        <OwnWork reach={reach} />
      </HomePart>
    ),
    accounts: (
      <>
        <HomePart part="money">
          <MoneyToComeIn section="accounts" />
        </HomePart>
        <HomePart part="dealers">
          <DealersOver reach={reach} />
        </HomePart>
        <HomePart part="monthEnd" rows={2}>
          <MonthEnd section="accounts" reach={reach} companies={companies} />
        </HomePart>
      </>
    ),
    hr: (
      <HomePart part="monthEnd" rows={2}>
        <MonthEnd section="hr" reach={reach} companies={companies} />
      </HomePart>
    ),
  };

  /** Where the Project Manager books a visit from here: the first of their companies they may. */
  const booksIn = entitiesOf('project').find((id) =>
    reach.may(id, ['projects.schedule.write', 'entity']),
  );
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
    store: (
      <Button asChild>
        <Link href="/leads/walk-in">
          <AddIcon />
          {t('actions.addWalkIn')}
        </Link>
      </Button>
    ),
    inventory: (
      <Suspense
        fallback={
          <Button asChild>
            <Link href="/inventory/dispatch">{t('actions.openDispatch')}</Link>
          </Button>
        }
      >
        <StartPickingButton />
      </Suspense>
    ),
    project:
      booksIn === undefined ? undefined : (
        <Button asChild>
          <Link href={bookVisitHref(booksIn)}>
            <VisitScheduleIcon />
            {t('actions.bookVisit')}
          </Link>
        </Button>
      ),
    field: (
      <Suspense>
        <OpenJobButton />
      </Suspense>
    ),
  };
  /** The menu screen each role's main button opens; Accounts and HR have theirs on what waits. */
  const opened: Partial<Record<DaySection, string>> = {
    caller: 'calling',
    converter: 'converting',
    lead: 'calling',
    store: 'leads-walk-in',
    inventory: 'inventory-dispatch',
    project: 'projects-schedule',
    field: 'projects',
  };
  const screen = opened[first];
  const mainButton = screen !== undefined && reach.page(first, screen) ? primary[first] : undefined;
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
          form={formOf(sections)}
          day={
            <HomePart part="day">
              <HomeDay sections={sections} reach={reach} />
            </HomePart>
          }
          waits={
            <>
              {sections.includes('field') ? (
                <HomePart part="job">
                  <JobNeeds />
                </HomePart>
              ) : null}
              {/* An engineer's own work waits in the field app, so theirs alone has no such list. */}
              {sections.every((s) => s === 'field') ? (
                // Nothing on most days, so no grey shape stands in its place.
                <Suspense fallback={null}>
                  <FirstSteps viewer={viewer.first} primary={false} />
                </Suspense>
              ) : (
                <HomePart part="waiting" rows={4}>
                  <HomeWaits
                    sections={sections}
                    reach={reach}
                    primaryHere={mainButton === undefined}
                    viewer={viewer.first}
                  />
                </HomePart>
              )}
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
                  // A role whose parts have nothing to say has no heading over nothing either.
                  <div key={s} className="flex min-w-0 flex-col gap-8 has-[>h2:only-child]:hidden">
                    <RoleHeading section={s} show={several} />
                    {main[s]}
                  </div>
                ),
              )}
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
        selfId={viewer.selfId}
        managesPeople={viewer.managesPeople}
        keepsStaffList={viewer.keepsStaffList}
      />
    </Suspense>
  );
}

/**
 * The landing inside the shell: the person's day (docs/runs/phase7/vs-home.md, Part A, and
 * vs-home-work.md, Part B). Every role has a home of its own; every other screen is in the menu.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await screenAccess(navRequires('home'));
  return <DayHome access={access} query={await searchParams} />;
}
