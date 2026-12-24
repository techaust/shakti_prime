import type { HeldTallyVoucherDto, HeldTallyVoucherPageDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listHeldTallySnapshots, listHeldTallyVouchers } from '../../../../actions/tally';
import { momentValues } from '../../../../components/date-time';
import { OrderName } from '../../../../components/finance/order-name';
import { RecordCell } from '../../../../components/finance/tally-record';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { Page } from '../../../../components/shell/page';
import { MarkRemoved } from '../../../../components/tally/mark-removed';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { formatCount } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { visibleNav } from '../../../../screens/menu-access';
import { moneyCompany, recordId } from '../../../../screens/money-company';
import { isOfAnotherCompany } from '../../../../screens/other-company';
import { firstFailure } from '../../../../screens/result';
import { dailyCheckHref, dailyChecksHref } from '../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('tally-checks'),
    (await getTranslations('tallyWork'))('tabs.dailyCheck'),
  );
}

/**
 * One daily check that waits (`finance.recon.write`): the records it found gone from Tally, with
 * the order each changes, to be looked for there first. Marking them removed stands on this page
 * alone, so nobody confirms a check without its records in sight; sums are not shown, since a
 * purchase's is a supplier rate.
 */
export default async function TallyCheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ snapshotId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('tally-checks'));
  const [{ snapshotId: asked }, query] = await Promise.all([params, searchParams]);
  const snapshotId = recordId(asked);
  const company = moneyCompany(screen, query.company);
  const steps = stepsParam(query.show);
  const [t, tabs, held, records] = await Promise.all([
    getTranslations('dailyCheck'),
    getTranslations('tallyWork.tabs'),
    listHeldTallySnapshots(),
    readGrown<HeldTallyVoucherDto, HeldTallyVoucherPageDto>(steps, (page) =>
      listHeldTallyVouchers({ snapshotId, ...page }),
    ),
  ]);
  const list = dailyChecksHref(company.param);
  const back = { href: list, label: tabs('dailyCheck') };
  const check = held.ok
    ? held.data.find((c) => c.snapshotId === snapshotId && c.entityId === company.entityId)
    : undefined;
  if (check === undefined) {
    const failure = firstFailure(held);
    const here = dailyCheckHref(company.param, snapshotId);
    if (failure === undefined && (await isOfAnotherCompany(here, company.entityId))) notFound();
    return (
      <Page title={tabs('dailyCheck')} back={back} width="detail">
        {failure === undefined ? (
          <EmptyState
            title={t('gone')}
            message={t('goneNote')}
            action={
              <Button asChild variant="secondary">
                <Link href={list}>{t('seeChecks')}</Link>
              </Button>
            }
          />
        ) : (
          <ReadFailed title={t('failed')} failure={failure} />
        )}
      </Page>
    );
  }
  const failure = firstFailure(records);
  const data = records.ok ? records.data : undefined;
  const others = Math.max(0, check.live - check.wouldRemove);
  // Purchases and debit notes show only to those who read supplier rates.
  const hidden = data === undefined ? 0 : Math.max(0, check.wouldRemove - data.total);
  const opensOrders = visibleNav(screen.principal.permissions).some((item) => item.id === 'orders');
  return (
    <Page
      title={t('title', { count: check.wouldRemove, gone: formatCount(check.wouldRemove) })}
      badge={<StatusBadge tone="warning">{t('waits')}</StatusBadge>}
      back={back}
      width="detail"
      description={
        <>
          {t.rich('about', {
            company: company.name,
            tally: check.tallyCompany,
            ...momentValues(check.asOf),
          })}
          {others === 0 ? null : ` ${t('others', { count: others, shown: formatCount(others) })}`}
        </>
      }
      secondary={
        data === undefined ? null : (
          <MarkRemoved
            check={check}
            shown={data}
            {...(data.nextCursor === null ? {} : { listed: data.items.length })}
            back={list}
          />
        )
      }
    >
      <WaitBand tone="you" title={t('lookFirst')} detail={t('lookFirstNote')} />
      {failure === undefined ? null : <ReadFailed title={t('recordsFailed')} failure={failure} />}
      {data === undefined ? null : (
        <Section title={t('records.title')}>
          {data.items.length === 0 ? (
            hidden === 0 ? (
              <EmptyState title={t('records.none')} message={t('records.noneNote')} />
            ) : null
          ) : (
            <PlainTable
              caption={t('records.title')}
              rows={data.items}
              rowKey={(v) => v.guid}
              columns={[
                {
                  id: 'record',
                  header: t('records.record'),
                  primary: true,
                  cell: (v) => <RecordCell record={v} />,
                },
                {
                  id: 'changes',
                  header: t('records.changes'),
                  cell: (v) => (
                    <WhatChanges record={v} entityId={check.entityId} opensOrders={opensOrders} />
                  ),
                },
              ]}
            />
          )}
          {hidden === 0 ? null : (
            <p className="text-text-muted text-body-dense">
              {t('records.hidden', { count: hidden })}
            </p>
          )}
          <GrowList
            shown={data.items.length}
            steps={steps}
            more={data.nextCursor !== null}
            href={dailyCheckHref(company.param, snapshotId, String(steps + 1))}
          />
        </Section>
      )}
    </Page>
  );
}

/** What marking a record removed changes on the order it is matched to. */
async function WhatChanges({
  record,
  entityId,
  opensOrders,
}: {
  record: HeldTallyVoucherDto;
  entityId: number;
  opensOrders: boolean;
}) {
  const t = await getTranslations('dailyCheck.records');
  const { order } = record;
  if (order === null) return <span className="text-text-muted">{t('nothing')}</span>;
  return t.rich(record.type === 'sales' ? 'invoiceOff' : 'owesAgain', {
    order: () => <OrderName entityId={entityId} order={order} opens={opensOrders} />,
  });
}
