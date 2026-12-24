import type { Metadata, Route } from 'next';
import { Button, cn } from '@shakti/ui';
import { AddIcon, CallIcon, VisitScheduleIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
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
import { ExecutivePart, ManagerPart, MarginsPart } from '../../../components/home/figures';
import { HomePart } from '../../../components/home/home-part';
import { Callers, TeamTargets } from '../../../components/home/lead';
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
  waitsFirst,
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
  return {
    viewed,
    companies: companyNames(access),
    held: homeSections(viewed.map((e) => e.roleKey)),
    entitiesOf: (section: HomeSection) => sectionEntities(viewed, section),
    stock: homeCompanies(principal.entityIds, access.entities),
    reach: homeReach(viewed, principal.entityIds, principal.id),
  };
}
type Viewer = ReturnType<typeof viewerOf>;

const VIEW_HREF: Record<HomeView, Route> = {
  day: '/home',
  figures: '/home?view=figures',
  inventory: '/home?view=inventory',
};

/** The line under the title: the day, and whose companies the page is about. */
async function DayAndCompanies({ viewer, now }: { viewer: Viewer; now: Date }) {
  const t = await getTranslations('home.day');
  const [only, ...others] = viewer.viewed;
  const day = { weekday: weekdayName(now), date: formatDate(istDay(now)) };
  return others.length === 0
    ? t('when', { ...day, company: only?.entityName ?? '' })
    : t('whenAll', { ...day, count: viewer.viewed.length });
}

/**
 * The day, then what waits with the main part under it and the figures beside: one column where
 * there is less room, counted in the reader's own text size. In one column, as on a phone, a team
 * lead sees what needs them before the team's day (`waitsFirst`).
 */
function Columns({
  day,
  waits,
  main,
  side,
  waitsFirst,
}: {
  day: ReactNode;
  waits: ReactNode;
  main: ReactNode;
  side: ReactNode;
  waitsFirst: boolean;
}) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-x-9 gap-y-8 @min-[46rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <div
          className={cn('min-w-0 @min-[46rem]:col-span-2', waitsFirst && '@max-[46rem]:[order:2]')}
        >
          {day}
        </div>
        <div className={cn('flex min-w-0 flex-col gap-8', waitsFirst && '@max-[46rem]:contents')}>
          <div
            className={cn('flex min-w-0 flex-col gap-8', waitsFirst && '@max-[46rem]:[order:1]')}
          >
            {waits}
          </div>
          <div
            className={cn(
              'flex min-w-0 flex-col gap-8 empty:hidden',
              waitsFirst && '@max-[46rem]:[order:3]',
            )}
          >
            {main}
          </div>
        </div>
        <aside
          className={cn('flex min-w-0 flex-col gap-8', waitsFirst && '@max-[46rem]:[order:4]')}
        >
          {side}
        </aside>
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
    store: (
      <>
        <HomePart part="goodsOut">
          <GoodsOut />
        </HomePart>
        <HomePart part="goodsIn">
          <GoodsIn reach={reach} />
        </HomePart>
      </>
    ),
    inventory: (
      <HomePart part="toPick" rows={5}>
        <ToPick />
      </HomePart>
    ),
    project: (
      <HomePart part="tomorrow">
        <Tomorrow />
      </HomePart>
    ),
    field: (
      <HomePart part="nextVisits">
        <NextVisits />
      </HomePart>
    ),
    accounts: (
      <HomePart part="whoToAsk" rows={5}>
        <WhoToAsk />
      </HomePart>
    ),
    hr: (
      <HomePart part="notIn">
        <NotInYet companies={companies} />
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
          <MoneyToComeIn section="executive" />
        </HomePart>
        <HomePart part="stuck">
          <LateProjects />
        </HomePart>
      </>
    ),
    store: (
      <>
        <HomePart part="runningLow">
          <RunningLow />
        </HomePart>
        <HomePart part="counts" rows={2}>
          <StockCounts />
        </HomePart>
      </>
    ),
    inventory: (
      <>
        {held.includes('store') ? null : (
          <HomePart part="runningLow">
            <RunningLow />
          </HomePart>
        )}
        <HomePart part="notMoving" rows={2}>
          <NotMoving companies={companies} />
        </HomePart>
      </>
    ),
    project: (
      <>
        <HomePart part="stages" rows={5}>
          <Stages />
        </HomePart>
        <HomePart part="people" rows={2}>
          <TeamToday />
        </HomePart>
      </>
    ),
    field: (
      <HomePart part="ownWork">
        <OwnWork />
      </HomePart>
    ),
    accounts: (
      <>
        <HomePart part="money">
          <MoneyToComeIn section="accounts" />
        </HomePart>
        <HomePart part="dealers">
          <DealersOver />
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
      entitiesOf('project')[0] === undefined ? null : (
        <Button asChild>
          <Link href={bookVisitHref(entitiesOf('project')[0] ?? 0)}>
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
  const mainButton =
    screen !== undefined && viewed.some((e) => reach.opens(e.entityId, screen))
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
          <BriefingPart companies={companies} links={checkLinks} />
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
        <Columns
          waitsFirst={waitsFirst(first)}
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
              {sections.every((s) => s === 'field') ? null : (
                <HomePart part="waiting" rows={4}>
                  <HomeWaits
                    sections={sections}
                    reach={reach}
                    primaryHere={mainButton === undefined}
                  />
                </HomePart>
              )}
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

/**
 * The landing inside the shell: the person's day (docs/runs/phase7/vs-home.md, Part A, and
 * vs-home-work.md, Part B). Every role has a home of its own; every other screen is in the menu.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await screenAccess(navRequires('home'));
  return <DayHome access={access} query={await searchParams} />;
}
