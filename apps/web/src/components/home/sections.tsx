import type {
  CreditHomeDto,
  MoneyToGiveBackCountDto,
  PipelineStagesDto,
  ResponseTimeDto,
  SalesOverviewDto,
  SalesTotalDto,
} from '@shakti/contracts';
import { Button, CardList, EmptyState } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatRupees } from '../../screens/format';
import type { HomeReach } from '../../screens/home-waiting';
import { ordersHref } from '../../screens/order-filter';
import { recordsHref } from '../../screens/tally-work';
import { ScrollTable } from './scroll-table';
import { HomeBlock, Stat } from './progress';

/** A company's name above its figures, only where the page shows more than one company. */
function Company({ show, name }: { show: boolean; name: string | undefined }) {
  if (!show || name === undefined) return null;
  return <h3 className="font-semibold">{name}</h3>;
}

/** Open leads by stage, one block per pipeline. */
export async function PipelineBlocks({
  pipelines,
  companies,
  showCompany,
}: {
  pipelines: readonly PipelineStagesDto[];
  companies: Record<number, string>;
  showCompany: boolean;
}) {
  const t = await getTranslations('home.pipeline');
  if (pipelines.length === 0) return <EmptyState message={t('empty')} />;
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2">
        {pipelines.map((pipeline) => (
          <div
            key={`${String(pipeline.entityId)}-${pipeline.pipelineId}`}
            className="bg-surface border-border flex flex-col gap-3 rounded-lg border p-4"
          >
            <h3 className="font-semibold">
              {showCompany
                ? t('pipelineIn', {
                    pipeline: pipeline.pipelineName,
                    company: companies[pipeline.entityId] ?? '',
                  })
                : pipeline.pipelineName}
            </h3>
            <table className="w-full text-sm">
              <caption className="sr-only">
                {t('caption', { pipeline: pipeline.pipelineName })}
              </caption>
              <thead className="text-text-muted">
                <tr>
                  <th scope="col" className="py-1 text-left font-medium">
                    {t('stage')}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {t('leads')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pipeline.stages.map((stage) => (
                  <tr key={stage.stageId} className="border-border border-t">
                    <th scope="row" className="py-1.5 text-left font-normal">
                      {stage.stageName}
                    </th>
                    <td className="py-1.5 text-right tabular-nums">{formatCount(stage.leads)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The General Manager's overview: first calls past their limit, then the pipeline by stage. */
export async function ManagerSection({
  response,
  pipelines,
  companies,
}: {
  response: readonly ResponseTimeDto[];
  pipelines: readonly PipelineStagesDto[];
  companies: Record<number, string>;
}) {
  const t = await getTranslations('home.manager');
  const showCompany = response.length > 1;
  return (
    <>
      <HomeBlock id="home-manager-response" title={t('responseHeading')}>
        {response.map((r) => (
          <div key={r.entityId} className="@container flex flex-col gap-2">
            <Company show={showCompany} name={companies[r.entityId]} />
            {r.limitSet ? (
              <dl className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-2">
                <Stat label={t('waitingPastLimit')} value={formatCount(r.waitingPastLimit)} />
                <Stat label={t('calledLate')} value={formatCount(r.calledLate)} />
              </dl>
            ) : (
              <p className="text-text-muted">{t('noLimit')}</p>
            )}
          </div>
        ))}
      </HomeBlock>
      <HomeBlock id="home-manager-pipeline" title={t('pipelineHeading')}>
        <PipelineBlocks pipelines={pipelines} companies={companies} showCompany={showCompany} />
      </HomeBlock>
    </>
  );
}

/** Accounts: the money to give back in each company that has any, with a way to its list. */
export async function MoneyBackSection({
  waiting,
  companies,
  reach,
}: {
  waiting: readonly MoneyToGiveBackCountDto[];
  companies: Record<number, string>;
  reach: HomeReach;
}) {
  if (waiting.length === 0) return null;
  const [t, words] = await Promise.all([
    getTranslations('home.accounts'),
    getTranslations('moneyBack'),
  ]);
  return (
    <HomeBlock id="home-accounts-money-back" title={words('caption')}>
      {waiting.map((m) => (
        <div key={m.entityId} className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <Company show={Object.keys(companies).length > 1} name={companies[m.entityId]} />
            <p>
              {t('moneyBack', {
                count: m.orders,
                shown: formatCount(m.orders),
                owed: formatRupees(m.owed),
              })}
            </p>
          </div>
          {reach.opens(m.entityId, 'reconciliation') ? (
            <Button asChild variant="secondary" size="sm">
              <Link
                href={recordsHref(String(m.entityId), 'give-back')}
                aria-label={t('openMoneyBackOf', { company: companies[m.entityId] ?? '' })}
              >
                {t('openMoneyBack')}
              </Link>
            </Button>
          ) : null}
        </div>
      ))}
    </HomeBlock>
  );
}

/** Accounts: dealer credit at a glance, with a way to the dealers. */
export async function AccountsSection({
  credit,
  companies,
  reach,
}: {
  credit: readonly CreditHomeDto[];
  companies: Record<number, string>;
  reach: HomeReach;
}) {
  const t = await getTranslations('home.accounts');
  return (
    <HomeBlock
      id="home-accounts-credit"
      title={t('heading')}
      actions={
        reach.page('accounts', 'dealer-credit') ? (
          <Button asChild variant="secondary">
            <Link href="/dealer-credit">{t('open')}</Link>
          </Button>
        ) : undefined
      }
    >
      {credit.map((c) => (
        <div key={c.entityId} className="@container flex flex-col gap-2">
          <Company show={credit.length > 1} name={companies[c.entityId]} />
          <dl className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-3">
            <Stat
              label={t('held')}
              value={
                // The orders page holds every company viewed, so one company's figure is its list
                // only while that company is viewed alone.
                reach.viewed.length === 1 && reach.opens(c.entityId, 'orders') ? (
                  <Link
                    href={ordersHref('held')}
                    aria-label={t('openHeld', { count: formatCount(c.heldOrders) })}
                    className="text-accent-text hover:underline"
                  >
                    {formatCount(c.heldOrders)}
                  </Link>
                ) : (
                  formatCount(c.heldOrders)
                )
              }
            />
            <Stat label={t('overLimit')} value={formatCount(c.dealersOverLimit)} />
            <Stat label={t('overdue')} value={formatCount(c.overdueInvoices)} />
          </dl>
        </div>
      ))}
    </HomeBlock>
  );
}

/** The Executive's overview: the pipeline by stage, then quotes and orders per company and in all. */
export async function ExecutiveSection({
  sales,
  pipelines,
  companies,
}: {
  sales: SalesOverviewDto;
  pipelines: readonly PipelineStagesDto[];
  companies: Record<number, string>;
}) {
  const t = await getTranslations('home.executive');
  const number = 'px-3 py-2 text-right tabular-nums';
  const { companies: perCompany, total } = sales;
  const salesFields = (s: SalesTotalDto) => [
    { id: 'quotesSent', label: t('quotesSent'), value: formatCount(s.quotesSent), numeric: true },
    {
      id: 'quotesAccepted',
      label: t('quotesAccepted'),
      value: formatCount(s.quotesAccepted),
      numeric: true,
    },
    {
      id: 'ordersConfirmed',
      label: t('ordersConfirmed'),
      value: formatCount(s.ordersConfirmed),
      numeric: true,
    },
    {
      id: 'ordersValue',
      label: t('ordersValue'),
      value: formatRupees(s.ordersValue),
      numeric: true,
    },
  ];
  return (
    <>
      <HomeBlock id="home-executive-sales" title={t('salesHeading')}>
        {/* A card per company on a phone, the group's total last (docs/08-design-system.md §5). */}
        <CardList
          label={t('caption')}
          items={[
            ...perCompany.map((s) => ({
              key: String(s.entityId),
              title: companies[s.entityId] ?? '',
              fields: salesFields(s),
            })),
            ...(perCompany.length > 1
              ? [{ key: 'group', title: t('group'), fields: salesFields(total) }]
              : []),
          ]}
        />
        <ScrollTable label={t('caption')} className="hidden md:block">
          <table className="w-full min-w-xl text-sm">
            <caption className="sr-only">{t('caption')}</caption>
            <thead className="bg-surface-2 text-text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('company')}
                </th>
                <th scope="col" className={`${number} font-medium`}>
                  {t('quotesSent')}
                </th>
                <th scope="col" className={`${number} font-medium`}>
                  {t('quotesAccepted')}
                </th>
                <th scope="col" className={`${number} font-medium`}>
                  {t('ordersConfirmed')}
                </th>
                <th scope="col" className={`${number} font-medium`}>
                  {t('ordersValue')}
                </th>
              </tr>
            </thead>
            <tbody>
              {perCompany.map((s) => (
                <tr key={s.entityId} className="border-border border-t">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {companies[s.entityId] ?? ''}
                  </th>
                  <td className={number}>{formatCount(s.quotesSent)}</td>
                  <td className={number}>{formatCount(s.quotesAccepted)}</td>
                  <td className={number}>{formatCount(s.ordersConfirmed)}</td>
                  <td className={number}>{formatRupees(s.ordersValue)}</td>
                </tr>
              ))}
            </tbody>
            {perCompany.length > 1 ? (
              <tfoot>
                <tr className="border-border bg-surface-2 border-t font-medium">
                  <th scope="row" className="px-3 py-2 text-left">
                    {t('group')}
                  </th>
                  <td className={number}>{formatCount(total.quotesSent)}</td>
                  <td className={number}>{formatCount(total.quotesAccepted)}</td>
                  <td className={number}>{formatCount(total.ordersConfirmed)}</td>
                  <td className={number}>{formatRupees(total.ordersValue)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </ScrollTable>
      </HomeBlock>
      <HomeBlock id="home-executive-pipeline" title={t('pipelineHeading')}>
        <PipelineBlocks
          pipelines={pipelines}
          companies={companies}
          showCompany={perCompany.length > 1}
        />
      </HomeBlock>
    </>
  );
}
