import type { ImplementedImportKind, ImportJobStage } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listImportJobs, listImportKinds, readImportTabs } from '../../../actions/imports';
import { ImportList } from '../../../components/imports/import-list';
import { MoreRows } from '../../../components/procurement/more-rows';
import { ReadAgain } from '../../../components/procurement/read-again';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import {
  addressValue,
  buyingAddress,
  countOnTab,
  readSteps,
  stepsAsked,
} from '../../../screens/buying-list';
import { IMPORT_FIELDS_BY_KIND } from '../../../screens/import-wizard';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('imports'), (await getTranslations('buying.imports'))('title'));
}

const IMPORTS = '/imports';
const TABS = ['to_finish', 'ended'] as const satisfies readonly ImportJobStage[];
const KINDS = Object.keys(IMPORT_FIELDS_BY_KIND) as ImplementedImportKind[];

/**
 * Imports (IMP-01, docs/03-roadmap-appendix/backend-weeks-3-5.md §8): the files of the companies
 * being viewed that still wait for someone, and those that ended with what came of each, the
 * newest first, and the way to bring in another.
 */
export default async function ImportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('imports'));
  const query = await searchParams;
  const stage = addressValue(query.view) === 'ended' ? 'ended' : 'to_finish';
  // What waits is a handful, so only the files that ended are searched.
  const kind =
    stage === 'ended' ? KINDS.find((one) => one === addressValue(query.kind)) : undefined;
  const q = stage === 'ended' ? addressValue(query.q)?.slice(0, 80) : undefined;
  const steps = stepsAsked(query.show);
  const creators: Record<string, string> = {};

  const [t, imports, tabs, kinds, list] = await Promise.all([
    getTranslations('buying.imports'),
    getTranslations('imports'),
    readImportTabs(),
    listImportKinds(),
    readSteps(steps, async (page) => {
      const answer = await listImportJobs({
        stage,
        ...(kind === undefined ? {} : { kind }),
        ...(q === undefined ? {} : { search: q }),
        ...page,
      });
      // Each page names its own people; a long list keeps them all.
      if (answer.ok) Object.assign(creators, answer.data.creators);
      return answer;
    }),
  ]);
  const jobs = list.ok ? list.data.items : [];
  const failure = firstFailure(list);
  const counts = tabs.ok ? { to_finish: tabs.data.toFinish, ended: tabs.data.ended } : undefined;
  const tabHref = (tab: ImportJobStage) =>
    buyingAddress(IMPORTS, { view: tab === 'ended' ? tab : undefined }) as Route;
  const narrowed = kind !== undefined || q !== undefined;

  return (
    <Page
      title={t('title')}
      description={t('intro')}
      primary={
        <Button asChild>
          <Link href="/imports/new">
            <AddIcon aria-hidden />
            {t('add')}
          </Link>
        </Button>
      }
      tabs={
        <PageTabs label={t('views')}>
          {TABS.map((tab) => {
            const count = countOnTab(counts?.[tab]);
            return (
              <PageTab
                key={tab}
                asChild
                current={tab === stage}
                {...(count === undefined ? {} : { count })}
              >
                <Link href={tabHref(tab)}>{t(`tabs.${tab}`)}</Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      {stage === 'ended' ? (
        <ListFilters
          label={t('filters.label')}
          search={{ param: 'q', label: t('filters.search'), least: 1 }}
          startsOver={['show']}
          filters={[
            {
              param: 'kind',
              label: t('filters.kind'),
              all: t('filters.anyKind'),
              options: KINDS.map((value) => ({ value, label: imports(`kinds.${value}`) })),
            },
          ]}
        />
      ) : null}
      {failure === undefined ? null : <ReadAgain title={t('failed')} failure={failure} />}
      {jobs.length > 0 ? (
        <ImportList
          jobs={jobs}
          stage={stage}
          creators={creators}
          companies={companyNames(access)}
          showCompany={principal.entityIds.length > 1}
          me={principal.id}
          mayGoOn={kinds.ok ? kinds.data : []}
        />
      ) : null}
      {list.ok && list.data.nextCursor !== null ? (
        <MoreRows
          steps={steps}
          href={buyingAddress(IMPORTS, {
            view: stage === 'ended' ? stage : undefined,
            kind,
            q,
            show: steps + 1,
          })}
        />
      ) : null}
      {!list.ok || jobs.length > 0 ? null : narrowed ? (
        <EmptyState
          title={t('empty.noMatch')}
          message={t('empty.noMatchNote')}
          action={
            <Button asChild variant="secondary">
              <Link href={tabHref(stage)}>{t('empty.showAll')}</Link>
            </Button>
          }
        />
      ) : (
        <EmptyState title={t(`empty.${stage}.title`)} message={t(`empty.${stage}.note`)} />
      )}
    </Page>
  );
}
