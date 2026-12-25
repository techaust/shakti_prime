import { hasGrant } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listHeldTallySnapshots } from '../../../actions/tally';
import { DateTime } from '../../../components/date-time';
import { ListPlace } from '../../../components/finance/list-place';
import { TallyWorkPage } from '../../../components/finance/tally-work-page';
import { ReadFailed } from '../../../components/screens/read-failed';
import { navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { formatCount } from '../../../screens/format';
import { moneyCompany } from '../../../screens/money-company';
import { firstFailure } from '../../../screens/result';
import { dailyCheckHref } from '../../../screens/tally-work';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('tally-checks'),
    (await getTranslations('tallyWork'))('tabs.dailyCheck'),
  );
}

/**
 * Tally work, the daily check (`finance.recon.write`, docs/03-roadmap-appendix/phase5.md §6.3):
 * each day the connector sends every record Tally holds, and one missing from it was deleted or
 * cancelled there. A check that would mark many of a company's records as removed is likelier a
 * wrong company or an unfinished list, so it waits here until a person has seen its records; a
 * newer check of the company replaces it.
 */
export default async function TallyChecksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('tally-checks'));
  const company = moneyCompany(screen, (await searchParams).company);
  const [t, held] = await Promise.all([getTranslations('dailyCheck'), listHeldTallySnapshots()]);
  const failure = firstFailure(held);
  const checks = held.ok ? held.data.filter((c) => c.entityId === company.entityId) : undefined;
  return (
    <TallyWorkPage
      company={company}
      tab="dailyCheck"
      months={hasGrant(screen.principal.permissions, 'finance.cost.read', 'entity')}
      settles={hasGrant(screen.principal.permissions, 'finance.payment.write', 'entity')}
    >
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {checks === undefined ? null : (
        <ListPlace label={t('caption')}>
          {checks.length === 0 ? (
            <EmptyState title={t('empty')} message={t('emptyNote')} />
          ) : (
            <PlainTable
              caption={t('caption')}
              rows={checks}
              rowKey={(c) => c.snapshotId}
              columns={[
                {
                  id: 'company',
                  header: t('columns.company'),
                  primary: true,
                  cell: (c) => (
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{company.name}</span>
                      <span className="text-text-muted text-body-dense font-normal">
                        {t('inTally', { company: c.tallyCompany })}
                      </span>
                    </span>
                  ),
                },
                {
                  id: 'found',
                  header: t('columns.found'),
                  cell: (c) => (
                    <span className="flex flex-col">
                      {t('found', {
                        count: c.wouldRemove,
                        gone: formatCount(c.wouldRemove),
                        all: formatCount(c.live),
                      })}
                      <span className="text-text-muted text-body-dense">{t('foundNote')}</span>
                    </span>
                  ),
                },
                {
                  id: 'taken',
                  header: t('columns.taken'),
                  cell: (c) => <DateTime value={c.asOf} />,
                },
              ]}
              actions={{
                label: t('columns.action'),
                cell: (c) => (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={dailyCheckHref(company.param, c.snapshotId)}
                      prefetch={false}
                      aria-label={t('seeRecordsOf', { company: c.tallyCompany })}
                    >
                      {t('seeRecords')}
                    </Link>
                  </Button>
                ),
              }}
            />
          )}
        </ListPlace>
      )}
    </TallyWorkPage>
  );
}
