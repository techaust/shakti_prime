import { hasGrant } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { readCoversAllCompanies } from '../../../../actions/pricing';
import { getHub, listHubNames } from '../../../../actions/stock-work';
import { HubBins } from '../../../../components/inventory/hub-bins';
import {
  AddBinButton,
  AddHubButton,
  HubMore,
  HubSelect,
  HubTasks,
} from '../../../../components/inventory/hub-tasks';
import { StockTabs } from '../../../../components/inventory/stock-tabs';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';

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
  // Hubs are the group's: the company of the address is only carried to the other tabs of Stock.
  const asked = companyParam(query.company);
  const company = asked !== undefined && principal.entityIds.includes(asked) ? asked : undefined;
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
        tabs={<StockTabs current="hubs" grants={principal.permissions} company={company} />}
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
              company={company}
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
            href={withQuery(PATH, {
              company: company === undefined ? undefined : String(company),
              hub: chosen?.id,
              show: String(steps + 1),
            })}
          />
        ) : null}
      </Page>
    </HubTasks>
  );
}
