import { hasGrant, type JobCostEntryDto, type JobCostSheetDto } from '@shakti/contracts';
import { overBudget, toPaise } from '@shakti/domain';
import { Button, StatusBadge } from '@shakti/ui';
import { BarChart } from '@shakti/ui/bar-chart';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures, type FigureProps } from '@shakti/ui/figure';
import { OrdersIcon, ProjectsIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getJobCost } from '../../../../../actions/job-costs';
import { BesideFacts } from '../../../../../components/finance/beside-facts';
import { Day, dayValues } from '../../../../../components/finance/day';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { JOB_COST_SHEET_ENTRIES_MAX, JOB_COST_TYPES } from '../../../../../screens/contract-values';
import { formatCount, formatRupees } from '../../../../../screens/format';
import { istDay } from '../../../../../screens/ist';
import {
  entrySourceKey,
  jobCostHref,
  jobCostsHref,
  marginShareText,
} from '../../../../../screens/job-costs';
import { visibleNav } from '../../../../../screens/menu-access';
import { moneyCompany, recordId } from '../../../../../screens/money-company';
import { orderHref } from '../../../../../screens/orders';
import { projectHref } from '../../../../../screens/projects';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

/** The costs shown at first; a press shows the rest. */
const COSTS_SHOWN = 50;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-job-costs'),
    (await getTranslations('jobCosts.job'))('tabTitle'),
  );
}

/**
 * One job (docs/03-roadmap-appendix/phase5.md §8.2): how it did in three figures, where the money
 * went, every cost with where it came from, its budget, what was billed and who visited. The same
 * guard as Job costs; an order the caller may not read is not there. Every figure is the server's.
 */
export default async function JobCostPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-job-costs'));
  const [{ orderId: asked }, query] = await Promise.all([params, searchParams]);
  const orderId = recordId(asked);
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const [t, list, lines, result] = await Promise.all([
    getTranslations('jobCosts.job'),
    getTranslations('jobCosts'),
    getTranslations('finance.terms.segments'),
    getJobCost({ entityId, orderId }),
  ]);
  if (!result.ok && ['order_missing', 'forbidden'].includes(result.error)) notFound();
  const back = { href: jobCostsHref(company.param, {}), label: list('title') };
  if (!result.ok) {
    return (
      <Page title={t('tabTitle')} back={back} width="detail">
        <ReadFailed
          title={t('failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const sheet = result.data;
  const { permissions } = screen.principal;
  const opensOrders = visibleNav(permissions).some((item) => item.id === 'orders');
  const [project] = sheet.projects;
  const { rollup } = sheet;
  const over = overBudget({
    variance: rollup.variance === null ? null : toPaise(rollup.variance),
    budgetIncomplete: rollup.budgetIncomplete,
  });
  const about = `${[
    t('order', { order: sheet.soNo }),
    sheet.segment === null ? null : lines(sheet.segment),
    company.name,
  ]
    .filter((part) => part !== null)
    .join(', ')}.`;
  return (
    <Page
      width="detail"
      title={sheet.customerName ?? sheet.soNo}
      back={back}
      badge={over ? <StatusBadge tone="danger">{t('over')}</StatusBadge> : undefined}
      description={
        <>
          {about}{' '}
          {sheet.confirmedAt === null
            ? t('notConfirmed')
            : t.rich('confirmed', dayValues(istDay(new Date(sheet.confirmedAt))))}
        </>
      }
      secondary={
        project !== undefined && hasGrant(permissions, 'projects.read', 'own') ? (
          <Button asChild variant="secondary">
            <Link href={`${projectHref(entityId, project.id)}?tab=costs` as Route}>
              <ProjectsIcon aria-hidden />
              {t('openProject')}
            </Link>
          </Button>
        ) : null
      }
      primary={
        opensOrders ? (
          <Button asChild>
            <Link href={orderHref(entityId, orderId)}>
              <OrdersIcon aria-hidden />
              {t('openOrder')}
            </Link>
          </Button>
        ) : null
      }
    >
      <HowItDid sheet={sheet} />
      <BesideFacts label={t('beside')} facts={<Beside sheet={sheet} />}>
        <BarChart
          caption={t('kinds.title')}
          summary={t('kinds.summary', { total: formatRupees(rollup.totalCost) })}
          nameLabel={t('kinds.kind')}
          valueLabel={t('kinds.cost')}
          bars={JOB_COST_TYPES.filter((type) => toPaise(rollup.costs[type]) !== 0n).map((type) => ({
            id: type,
            name: list(`types.${type}`),
            value: Number(rollup.costs[type]),
            text: formatRupees(rollup.costs[type]),
          }))}
          emptyText={t('costs.none')}
        />
        <Costs sheet={sheet} all={query.show === 'all'} />
      </BesideFacts>
    </Page>
  );
}

/** The margin, the cost and the material, each with what it is compared with. */
async function HowItDid({ sheet: { rollup } }: { sheet: JobCostSheetDto }) {
  const t = await getTranslations('jobCosts.job.figures');
  const { budget, variance, budgetIncomplete, noRevenue, credited, costs } = rollup;
  const plain = (text: string): NonNullable<FigureProps['comparison']> => ({ text, sense: 'same' });
  const by = variance === null ? 0n : toPaise(variance);
  const material: NonNullable<FigureProps['comparison']> =
    budget === null
      ? plain(t('noBudget'))
      : budgetIncomplete
        ? plain(t('incomplete'))
        : by === 0n
          ? plain(t('onBudget', { budget: formatRupees(budget) }))
          : {
              text: t(by > 0n ? 'over' : 'under', {
                by: formatRupees((variance ?? '').replace('-', '')),
                budget: formatRupees(budget),
              }),
              sense: by > 0n ? 'worse' : 'better',
              went: by > 0n ? 'up' : 'down',
            };
  return (
    <Figures>
      <Figure
        label={t('margin')}
        value={noRevenue ? t(credited ? 'credited' : 'notBilled') : formatRupees(rollup.margin)}
        comparison={plain(
          noRevenue
            ? t(credited ? 'nothingBilled' : 'onceBilled')
            : t('share', { share: marginShareText(rollup.marginShareBp) ?? '' }),
        )}
      />
      <Figure
        label={t('cost')}
        value={formatRupees(rollup.totalCost)}
        comparison={plain(
          noRevenue ? t('soFar') : t('billed', { revenue: formatRupees(rollup.revenue) }),
        )}
      />
      <Figure label={t('material')} value={formatRupees(costs.material)} comparison={material} />
    </Figures>
  );
}

/** Every cost, the newest first, with where it came from as far as the viewer reads the source. */
async function Costs({ sheet, all }: { sheet: JobCostSheetDto; all: boolean }) {
  const t = await getTranslations('jobCosts.job.costs');
  const list = await getTranslations('jobCosts');
  const entries = [...sheet.entries].reverse();
  const shown = all ? entries : entries.slice(0, COSTS_SHOWN);
  const sourceOf = (entry: JobCostEntryDto): string => {
    const key = entrySourceKey(entry);
    if (key === 'dispatch') {
      return entry.dispatchNo === null
        ? list('sources.dispatchUnknown')
        : list('sources.dispatch', { number: entry.dispatchNo });
    }
    if (key === 'warrantyReplacement' || key === 'warrantyCredit') {
      return entry.warrantyClaimNo === null
        ? list(`sources.${key}Unknown`)
        : list(`sources.${key}`, { claim: entry.warrantyClaimNo });
    }
    return list(`sources.${key}`);
  };
  return (
    <Section title={t('title')} note={t('note')}>
      {sheet.entriesCut ? (
        <p className="text-text-muted">{t('cut', { count: JOB_COST_SHEET_ENTRIES_MAX })}</p>
      ) : null}
      {entries.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <PlainTable
          caption={t('caption')}
          rows={shown}
          rowKey={(entry) => entry.id}
          columns={[
            {
              id: 'source',
              header: t('source'),
              primary: true,
              cell: (entry) => (
                <span className="flex flex-col">
                  {sourceOf(entry)}
                  {entry.chargeNote === null ? null : (
                    <span className="text-text-muted text-body-dense font-normal break-words">
                      {entry.chargeNote}
                    </span>
                  )}
                </span>
              ),
            },
            {
              id: 'kind',
              header: t('kind'),
              cell: (entry) => list(`types.${entry.type}`),
            },
            { id: 'day', header: t('day'), cell: (entry) => <Day value={entry.incurredOn} /> },
            {
              id: 'amount',
              header: t('amount'),
              align: 'end',
              numeric: true,
              cell: (entry) => formatRupees(entry.amount),
            },
          ]}
          foot={{
            label: t('total'),
            values: { amount: formatRupees(sheet.rollup.totalCost) },
          }}
        />
      )}
      {shown.length === entries.length ? null : (
        <p>
          <Button asChild variant="secondary">
            <Link
              href={`${jobCostHref(sheet.entityId, sheet.orderId)}&show=all` as Route}
              scroll={false}
              prefetch={false}
            >
              {t('showAll', { count: entries.length, shown: formatCount(entries.length) })}
            </Link>
          </Button>
        </p>
      )}
    </Section>
  );
}

/** The budget as it was taken, what Tally billed, and who visited. */
async function Beside({ sheet }: { sheet: JobCostSheetDto }) {
  const t = await getTranslations('jobCosts.job');
  const list = await getTranslations('jobCosts');
  const { budget } = sheet;
  return (
    <div className="flex flex-col gap-6">
      <Section title={t('budget.title')}>
        {budget === null ? (
          <p className="text-text-muted">{t('budget.none')}</p>
        ) : (
          <>
            <p className="font-semibold tabular-nums">{formatRupees(budget.amount)}</p>
            <p className="text-text-muted text-body-dense">
              {t.rich('budget.taken', dayValues(istDay(new Date(budget.takenAt))))}{' '}
              {budget.uncostedItems > 0 ? t('budget.incomplete') : null}
            </p>
          </>
        )}
      </Section>
      <Section title={t('billed.title')}>
        {sheet.vouchers.length === 0 ? (
          <p className="text-text-muted">{t('billed.none')}</p>
        ) : (
          <>
            <Facts
              items={sheet.vouchers.map((voucher) => ({
                id: voucher.id,
                label: t.rich('billed.voucher', {
                  kind: t(`billed.${voucher.kind}`),
                  number: voucher.voucherNo,
                  ...dayValues(voucher.voucherDate),
                }),
                value: formatRupees(
                  voucher.kind === 'credit_note'
                    ? `-${voucher.taxableValue}`
                    : voucher.taxableValue,
                ),
                numeric: true,
              }))}
            />
            <p className="text-text-muted text-body-dense">{t('billed.note')}</p>
          </>
        )}
      </Section>
      <Section title={t('engineers.title')}>
        {sheet.engineers.length === 0 ? (
          <p className="text-text-muted">{t('engineers.none')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {sheet.engineers.map((engineer) => (
              <li key={engineer.id}>{engineer.name ?? list('hidden')}</li>
            ))}
          </ul>
        )}
      </Section>
      {sheet.projects.length < 2 ? null : (
        <Section title={t('projects.title')}>
          <ul className="flex flex-col gap-1">
            {sheet.projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={`${projectHref(sheet.entityId, project.id)}?tab=costs` as Route}
                  className="text-accent-text hover:underline"
                >
                  {project.projectNo}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
