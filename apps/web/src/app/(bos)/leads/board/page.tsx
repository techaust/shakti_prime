import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { leadFormOptions, listBoardLeads } from '../../../../actions/crm';
import { countBoardKinds, listLeadHolders } from '../../../../actions/leads-list';
import { BoardTabs } from '../../../../components/leads/board-tabs';
import { leadsHeaderActions } from '../../../../components/leads/header-actions';
import { LeadBoardScreen } from '../../../../components/leads/lead-board-screen';
import { LeadsViewSwitch } from '../../../../components/leads/view-switch';
import { FailureMessage } from '../../../../components/screens/failure';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { SEARCH_MIN_CHARS } from '../../../../screens/contract-values';
import {
  BOARD_SHOW,
  boardShowFrom,
  kindAsked,
  kindShown,
  statesFor,
} from '../../../../screens/lead-board';
import { leadsAddress } from '../../../../screens/leads-list';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('leads'), (await getTranslations('leads'))('title'));
}

/**
 * Leads as a board (docs/runs/phase7/vs-customers.md, point 10): the kinds of work are its views,
 * and it opens on the first that holds a lead. The companies are those chosen at the top of the
 * page. The address holds the kind, the search and the filters.
 */
export default async function LeadsBoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('leads'));
  const query = await searchParams;
  const t = await getTranslations('leads');
  const words = await getTranslations('leadBoard');
  const list = await getTranslations('leadsList');
  const show = boardShowFrom(Array.isArray(query.show) ? query.show[0] : query.show);
  const { q, ownerId } = leadsAddress(query).filters;
  const filters = {
    ...(q === undefined ? {} : { q }),
    ...(ownerId === undefined ? {} : { ownerId }),
  };
  const states = statesFor(show);
  const [options, kinds, holders] = await Promise.all([
    leadFormOptions(),
    countBoardKinds({ ...filters, states }),
    listLeadHolders(),
  ]);
  const kind = kinds.ok ? kindShown(kinds.data, kindAsked(query)) : undefined;
  const pipeline = options.ok
    ? options.data.pipelines.find((one) => one.key === kind?.key)
    : undefined;
  const people = holders.ok ? holders.data : [];
  const board =
    pipeline === undefined
      ? undefined
      : await listBoardLeads({ ...filters, pipelineKey: pipeline.key, states });

  return (
    <Page
      title={t('title')}
      {...await leadsHeaderActions(principal.permissions)}
      tabs={<BoardTabs kinds={kinds.ok ? kinds.data : []} current={pipeline?.key} query={query} />}
    >
      <div className="flex min-w-0 items-start justify-between gap-3 max-md:flex-col-reverse max-md:items-stretch md:flex-wrap">
        <ListFilters
          label={list('filtersLabel')}
          search={{ param: 'q', label: list('searchHint'), least: SEARCH_MIN_CHARS }}
          filters={[
            ...(people.length === 0
              ? []
              : [
                  {
                    param: 'with',
                    label: list('with'),
                    all: list('anyone'),
                    options: people.map((person) => ({ value: person.id, label: person.name })),
                  },
                ]),
            {
              param: 'show',
              label: words('show'),
              all: words('showOption.open'),
              options: BOARD_SHOW.filter((one) => one !== 'open').map((one) => ({
                value: one,
                label: words(`showOption.${one}`),
              })),
            },
          ]}
        />
        <LeadsViewSwitch current="board" keep={{ q, with: ownerId }} />
      </div>
      {!options.ok || !kinds.ok ? (
        <FailureMessage failure={firstFailure(options, kinds)} />
      ) : pipeline === undefined || board === undefined ? (
        <EmptyState message={words('noPipelines')} />
      ) : board.ok ? (
        <>
          {board.data.searchCapped ? <p className="text-text-muted">{list('capped')}</p> : null}
          <LeadBoardScreen
            // Another kind or filter is another board: its state starts afresh.
            key={`${pipeline.key}:${show}:${q ?? ''}:${ownerId ?? ''}`}
            initial={board.data}
            stages={pipeline.stages}
            pipelineKey={pipeline.key}
            filters={filters}
            show={show}
            companies={principal.entityIds.length > 1 ? companyNames(access) : undefined}
            can={{
              write: can('crm.lead.write', 'own'),
              assign: can('crm.lead.assign', 'own'),
            }}
          />
        </>
      ) : (
        <FailureMessage failure={firstFailure(board)} />
      )}
    </Page>
  );
}
