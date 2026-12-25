import type { ProjectBoardInput } from '@shakti/contracts';
import { Button, EmptyState, Skeleton } from '@shakti/ui';
import { ProjectsIcon, SettingsIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { ListSkeleton } from '@shakti/ui/skeletons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import {
  loadBoardPeople,
  loadContracts,
  loadFinishedProjects,
  loadProjectBoard,
} from '../../../actions/project-board';
import { BoardList } from '../../../components/projects/board-list';
import { Lanes } from '../../../components/projects/lanes';
import { ContractsList, FinishedList, HeldList } from '../../../components/projects/later-lists';
import { ProjectFilters } from '../../../components/projects/project-filters';
import { ReadFailed } from '../../../components/projects/read-failed';
import { ViewTabs } from '../../../components/projects/view-tabs';
import { Page } from '../../../components/shell/page';
import { PageMore } from '../../../components/shell/page-more';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { istToday } from '../../../screens/ist';
import {
  projectsAddress,
  projectsHref,
  visibleViews,
  type ProjectsAddress,
  type ProjectView,
} from '../../../screens/project-list';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

type Query = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('projects'), (await getTranslations('projects'))('title'));
}

/** What the parts of the page share: one read of the board, which gives the counts too. */
interface Shown {
  view: ProjectView;
  query: Query;
  address: ProjectsAddress;
  readsCompany: boolean;
  /** Writes projects, and renews contracts: the counts of what is to do are marked for them. */
  acts: Readonly<Record<'projects' | 'contracts', boolean>>;
  board: ReturnType<typeof loadProjectBoard>;
  boardInput: ProjectBoardInput;
  /** Company names by id, when the list holds more than one company's projects. */
  companies: Readonly<Record<number, string>> | undefined;
}

/**
 * Projects (docs/runs/phase7/vs-projects.md, points 2 to 6; docs/03-roadmap-appendix/phase4.md
 * §6.1) of every company chosen in the top bar, in five views, each with its address: what needs
 * attention, what goes on, the steps, what is finished and the maintenance contracts. Whoever
 * writes projects comes in on what needs them; a person with only their own has neither the steps
 * nor the contracts. The page draws at once and the lists follow, since their order comes from what
 * every project going on waits for.
 */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { principal, access, can } = await screenAccess(navRequires('projects'));
  const query = await searchParams;
  const address = projectsAddress(query);
  const { filters, step } = address;
  if (filters.entityId !== undefined && !principal.entityIds.includes(filters.entityId)) notFound();
  const readsCompany = can('projects.read', 'entity');
  // A report's link names a step or a kind of work alone, and counts every project going on.
  const counted = Object.keys(step).length > 0 || filters.segment !== undefined;
  const view = address.view ?? (can('projects.write', 'own') && !counted ? 'attention' : 'going');
  if (!visibleViews(readsCompany).includes(view)) notFound();

  const acts = {
    projects: can('projects.write', 'own'),
    contracts: can('projects.write', 'entity'),
  };
  const boardInput: ProjectBoardInput =
    view === 'attention' || view === 'going'
      ? { view, ...filters, ...step }
      : { view: 'steps', ...filters };
  const chosen = principal.entityIds.length > 1;
  const names = companyNames(access);
  const own = Object.fromEntries(principal.entityIds.map((id) => [id, names[id] ?? '']));
  const shown: Shown = {
    view,
    query,
    address,
    readsCompany,
    acts,
    board: loadProjectBoard(boardInput),
    boardInput,
    companies: chosen && filters.entityId === undefined ? own : undefined,
  };
  const t = await getTranslations('projects');
  return (
    <Page
      title={t('title')}
      description={view === 'contracts' ? t('contractsView.intro') : undefined}
      // The settings pages of an Executive, who changes what every new project follows.
      more={
        can('projects.write', 'all') ? (
          <PageMore
            label={t('more.label')}
            items={[
              {
                id: 'steps',
                label: t('more.steps'),
                icon: <SettingsIcon />,
                href: '/settings/project-steps',
              },
              {
                id: 'papers',
                label: t('more.papers'),
                icon: <SettingsIcon />,
                href: '/settings/document-requirements',
              },
            ]}
          />
        ) : undefined
      }
      tabs={
        <Suspense
          fallback={<ViewTabs view={view} readsCompany={readsCompany} acts={acts} query={query} />}
        >
          <CountedTabs {...shown} />
        </Suspense>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {view === 'steps' ? null : (
          <Suspense fallback={<Skeleton className="h-control max-md:h-control-phone max-w-lg" />}>
            <Filters
              {...shown}
              chosen={chosen && filters.entityId !== undefined ? own : undefined}
            />
          </Suspense>
        )}
        <Suspense key={view} fallback={<ListSkeleton label={t('loading')} rows={8} />}>
          <View {...shown} canRenew={can('projects.write', 'entity')} />
        </Suspense>
      </div>
    </Page>
  );
}

async function CountedTabs({ view, query, readsCompany, acts, board }: Shown) {
  const read = await board;
  return (
    <ViewTabs
      view={view}
      readsCompany={readsCompany}
      acts={acts}
      query={query}
      counts={read.ok ? read.data.counts : undefined}
    />
  );
}

async function Filters({
  view,
  query,
  readsCompany,
  board,
  chosen,
}: Shown & { chosen: Readonly<Record<number, string>> | undefined }) {
  // One's own projects are few, and are not narrowed by a person.
  const [read, people] = await Promise.all([
    board,
    readsCompany && view !== 'contracts' ? loadBoardPeople() : undefined,
  ]);
  return (
    <ProjectFilters
      view={view}
      people={people?.ok === true ? people.data.people : []}
      lanes={read.ok ? read.data.lanes : []}
      step={typeof query.step === 'string' && query.step !== '' ? query.step : undefined}
      companies={chosen}
    />
  );
}

function View(props: Shown & { canRenew: boolean }) {
  switch (props.view) {
    case 'steps':
      return <StepsView {...props} />;
    case 'finished':
      return <FinishedView {...props} />;
    case 'contracts':
      return <ContractsView {...props} />;
    default:
      return <GoingView {...props} view={props.view} />;
  }
}

/** What a list is read by: another search is another list, and starts at its first line. */
const listKey = (input: unknown, companies: Shown['companies']) =>
  JSON.stringify([input, Object.keys(companies ?? {})]);

/** Whether the address narrows the list, so that an empty one is a search that found nothing. */
const narrowed = ({ address: { filters, step } }: Shown) =>
  Object.keys(filters).length + Object.keys(step).length > 0;

async function NothingFound({ view }: { view: ProjectView }) {
  const t = await getTranslations('projects');
  return (
    <EmptyState
      icon={<ProjectsIcon />}
      title={t('empties.foundTitle')}
      message={t('empties.found')}
      action={
        <Button asChild variant="secondary">
          <Link href={projectsHref(view)}>{t('list.clear')}</Link>
        </Button>
      }
    />
  );
}

async function GoingView({ view, ...shown }: Shown & { view: 'attention' | 'going' }) {
  const read = await shown.board;
  if (!read.ok) return <ReadFailed failure={firstFailure(read)} />;
  const { rows, nextCursor, held, heldCursor } = read.data;
  const t = await getTranslations('projects');
  const list = { read: shown.boardInput, companies: shown.companies };
  const key = listKey(shown.boardInput, shown.companies);
  if (rows.length === 0 && held.length === 0) {
    if (narrowed({ view, ...shown })) return <NothingFound view={view} />;
    const { going, finished } = read.data.counts;
    if (going + finished === 0) {
      return (
        <EmptyState
          icon={<ProjectsIcon />}
          title={t('empties.noneTitle')}
          message={t(shown.readsCompany ? 'empties.going' : 'empties.goingOwn')}
        />
      );
    }
    return view === 'attention' ? (
      <EmptyState
        icon={<ProjectsIcon />}
        title={t('empties.attentionTitle')}
        message={t('empties.attention')}
        action={
          <Button asChild variant="secondary">
            <Link href={projectsHref('going')}>{t('empties.attentionLink')}</Link>
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<ProjectsIcon />}
        title={t('empties.goingTitle')}
        message={t(shown.readsCompany ? 'empties.going' : 'empties.goingOwn')}
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('empties.goingTitle')}</p>
      ) : (
        <BoardList key={key} view={view} first={rows} cursor={nextCursor} {...list} />
      )}
      {held.length === 0 ? null : (
        <Section title={t('onHold.title')} note={read.data.counts.held}>
          <HeldList key={key} first={held} cursor={heldCursor} {...list} />
        </Section>
      )}
    </div>
  );
}

async function StepsView({ board, query }: Shown) {
  const read = await board;
  if (!read.ok) return <ReadFailed failure={firstFailure(read)} />;
  return <Lanes lanes={read.data.lanes} first={read.data.rows} query={query} />;
}

async function FinishedView(shown: Shown) {
  const input = shown.address.filters;
  const read = await loadFinishedProjects(input);
  if (!read.ok) return <ReadFailed failure={firstFailure(read)} />;
  if (read.data.items.length === 0) {
    if (narrowed(shown)) return <NothingFound view="finished" />;
    const t = await getTranslations('projects.empties');
    return (
      <EmptyState icon={<ProjectsIcon />} title={t('finishedTitle')} message={t('finished')} />
    );
  }
  return (
    <FinishedList
      key={listKey(input, shown.companies)}
      first={read.data.items}
      cursor={read.data.nextCursor}
      read={input}
      companies={shown.companies}
    />
  );
}

async function ContractsView({ address, companies, canRenew }: Shown & { canRenew: boolean }) {
  const input = {
    ...(address.filters.entityId === undefined ? {} : { entityId: address.filters.entityId }),
    ...(address.contracts === undefined ? {} : { state: address.contracts }),
  };
  const read = await loadContracts(input);
  if (!read.ok) return <ReadFailed failure={firstFailure(read)} />;
  if (read.data.items.length === 0) {
    const t = await getTranslations('projects.empties');
    return (
      <EmptyState
        icon={<ProjectsIcon />}
        title={t(address.contracts === undefined ? 'contractsTitle' : 'contractsStateTitle')}
        message={t(address.contracts === undefined ? 'contracts' : 'contractsState')}
      />
    );
  }
  return (
    <ContractsList
      key={listKey(input, companies)}
      first={read.data.items}
      cursor={read.data.nextCursor}
      read={input}
      today={istToday(new Date())}
      canRenew={canRenew}
      companies={companies}
    />
  );
}
