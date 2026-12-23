import { hasGrant, type BinDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { readCoversAllCompanies } from '../../../../actions/pricing';
import { getHub, listHubNames } from '../../../../actions/stock-work';
import {
  AddBinButton,
  AddHubButton,
  BinMore,
  HubMore,
  HubSelect,
  HubTasks,
} from '../../../../components/inventory/hub-tasks';
import type { Hub } from '../../../../components/inventory/hub-forms';
import { StockTabs } from '../../../../components/inventory/stock-tabs';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { BIN_KINDS } from '../../../../screens/contract-values';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import { oneOf } from '../../../../screens/words';

export const dynamic = 'force-dynamic';

const PATH = '/inventory/hubs';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-hubs'),
    (await getTranslations('inventory.hubs'))('title'),
  );
}

/**
 * Hubs and bins (docs/03-roadmap-appendix/phase3.md §5): one of the group's hubs at a time
 * (`?hub=`, the first by its name otherwise) with its bins. An Executive acting for every company
 * adds, changes and archives them (ADR 0016), and a stock handler prints their labels (Q1).
 */
export default async function HubsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, activeEntityId } = await screenAccess(navRequires('inventory-hubs'));
  const query = await searchParams;
  const steps = stepsParam(query.show);
  const holdsWrite = hasGrant(principal.permissions, 'inventory.stock.adjust', 'all');
  const [t, names, covers] = await Promise.all([
    getTranslations('inventory.hubs'),
    listHubNames(),
    // Hubs and bins are shared: changes are offered only while the person acts for every company.
    holdsWrite ? readCoversAllCompanies() : undefined,
  ]);
  const edits = covers?.ok === true && covers.data;
  // A bin is the group's: its labels are asked for in the company the person acts in.
  const labelsFor = hasGrant(principal.permissions, 'inventory.stock.move', 'entity')
    ? (activeEntityId ?? principal.entityIds[0] ?? null)
    : null;
  const hubs = names.ok ? names.data.hubs : [];
  const chosen =
    hubs.find((hub) => hub.id === query.hub) ??
    hubs.find((hub) => hub.kind !== 'transit') ??
    hubs[0];
  const read =
    chosen === undefined
      ? undefined
      : await readGrown(steps, async (page) => {
          const answer = await getHub({ hubId: chosen.id, ...page });
          return answer.ok
            ? {
                ok: true,
                data: {
                  hub: answer.data.hub,
                  items: answer.data.bins,
                  nextCursor: answer.data.nextCursor,
                },
              }
            : answer;
        });
  const hub = read?.ok === true ? read.data.hub : undefined;
  // The bins of a hub in transit are the system's own, one for each pair of hubs.
  const keeps = hub !== undefined && hub.kind !== 'transit' ? hub : undefined;
  const prints = labelsFor !== null && keeps !== undefined;
  const failure = read === undefined ? firstFailure(names) : firstFailure(names, read);

  return (
    <HubTasks labelsFor={labelsFor}>
      <Page
        title={t('title')}
        description={t('intro')}
        {...(edits ? { primary: <AddHubButton /> } : {})}
        {...(edits && keeps !== undefined ? { secondary: <AddBinButton hub={keeps} /> } : {})}
        {...(hub !== undefined && (edits || prints)
          ? { more: <HubMore hub={hub} edits={edits} labels={prints} /> }
          : {})}
        tabs={<StockTabs current="hubs" grants={principal.permissions} />}
      >
        {holdsWrite && !edits ? (
          <NoticeBand tone="plain" title={t('groupNote')} detail={t('groupNoteHow')} />
        ) : null}
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
        {names.ok && chosen === undefined ? (
          <EmptyState title={t('empty')} message={t('emptyNote')} />
        ) : null}
        {chosen !== undefined && hubs.length > 1 ? (
          <div className="max-w-80">
            <HubSelect
              hubs={hubs.map(({ id, name }) => ({ id, name }))}
              current={chosen.id}
            />
          </div>
        ) : null}
        {read?.ok === true ? (
          <HubBins
            hub={read.data.hub}
            bins={read.data.items}
            edits={edits && keeps !== undefined}
            labels={prints}
          />
        ) : null}
        {read?.ok === true ? (
          <GrowList
            shown={read.data.items.length}
            steps={steps}
            more={read.data.nextCursor !== null}
            href={withQuery(PATH, { hub: chosen?.id, show: String(steps + 1) })}
          />
        ) : null}
      </Page>
    </HubTasks>
  );
}

/** The hub: what kind it is, where it stands and whom it serves first, then its bins. */
async function HubBins({
  hub,
  bins,
  edits,
  labels,
}: {
  hub: Hub;
  bins: readonly BinDto[];
  edits: boolean;
  labels: boolean;
}) {
  const t = await getTranslations('inventory.hubs');
  const kinds = await getTranslations('inventory.hubKinds');
  const binKinds = await getTranslations('inventory.binKinds');
  const facts = [
    { id: 'kind', label: t('facts.kind'), value: kinds(hub.kind) },
    { id: 'code', label: t('facts.code'), value: hub.code },
    ...(hub.address === null
      ? []
      : [{ id: 'address', label: t('facts.address'), value: hub.address }]),
    ...(hub.pinCode === null
      ? []
      : [{ id: 'pin', label: t('facts.pinCode'), value: hub.pinCode, numeric: true }]),
    ...(hub.pinCodes.length === 0
      ? []
      : [
          {
            id: 'serves',
            label: t('facts.serves'),
            value: t('facts.pinCodes', { count: hub.pinCodes.length }),
          },
        ]),
  ];
  return (
    <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
      <Section title={t('binsCaption', { name: hub.name })}>
        {bins.length === 0 ? (
          <EmptyState title={t('noBins')} message={t('noBinsNote')} />
        ) : (
          <PlainTable
            caption={t('binsCaption', { name: hub.name })}
            rows={bins}
            rowKey={(bin) => bin.id}
            columns={[
              {
                id: 'code',
                header: t('columns.bin'),
                primary: true,
                cell: (bin) => <span className="font-semibold">{bin.code}</span>,
              },
              {
                id: 'kind',
                header: t('columns.kind'),
                cell: (bin) => (oneOf(BIN_KINDS, bin.kind) ? binKinds(bin.kind) : ''),
              },
            ]}
            {...(edits || labels
              ? {
                  actions: {
                    label: t('columns.actions'),
                    cell: (bin: BinDto) => (
                      <BinMore hub={hub} bin={bin} edits={edits} labels={labels} />
                    ),
                  },
                }
              : {})}
          />
        )}
      </Section>
      <Section title={t('aboutHub')}>
        <Facts items={facts} />
      </Section>
    </div>
  );
}
