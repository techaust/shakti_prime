import type {
  AgentsOverviewDto,
  CashOverviewDto,
  ManagerSlaDto,
  SalesBySegmentOverviewDto,
  SegmentSalesDto,
  SlaFigureDto,
} from '@shakti/contracts';
import { Button, CardList, EmptyState } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { formatShare } from '../../screens/agents';
import { HomeBlock, Stat } from './progress';
import { ScrollTable } from './scroll-table';

// RP1a's parts of the home page (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01): the
// Executive's sales by business line, money to come in and agents, and the General Manager's
// figures of what waits on the team. Counts and selling values only: no cost or margin.

/** A company's name above its figures, only where the page shows more than one company. */
function Company({ show, name }: { show: boolean; name: string | undefined }) {
  if (!show || name === undefined) return null;
  return <h3 className="font-semibold">{name}</h3>;
}

/** Orders confirmed this month by business line, per company and for the group. */
export async function SalesBySegmentBlock({
  sales,
  companies,
  linked,
}: {
  sales: SalesBySegmentOverviewDto;
  companies: Record<number, string>;
  /** Whether the reports open for the reader. */
  linked: boolean;
}) {
  const t = await getTranslations('home.executive');
  const parts = [
    ...sales.companies.map((c) => ({
      key: String(c.entityId),
      name: companies[c.entityId] ?? '',
      segments: c.segments,
    })),
    ...(sales.companies.length > 1
      ? [{ key: 'group', name: t('group'), segments: sales.total }]
      : []),
  ];
  return (
    <HomeBlock
      id="home-executive-segments"
      title={t('segmentsHeading')}
      actions={
        linked ? (
          <Button asChild variant="secondary">
            <Link href="/reports">{t('reportsLink')}</Link>
          </Button>
        ) : undefined
      }
    >
      {sales.total.length === 0 ? (
        <EmptyState message={t('segmentsEmpty')} />
      ) : (
        parts.map((part) => (
          <div key={part.key} className="@container flex flex-col gap-2">
            <Company show={parts.length > 1} name={part.name} />
            {part.segments.length === 0 ? (
              <p className="text-text-muted">{t('segmentsEmpty')}</p>
            ) : (
              <dl
                aria-label={t('segmentsCaption')}
                className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-2 @min-[52rem]:grid-cols-4"
              >
                {part.segments.map((s: SegmentSalesDto) => (
                  <Stat
                    key={s.segment}
                    label={t(`segments.${s.segment}`)}
                    value={formatRupees(s.ordersValue)}
                    hint={t('ordersCount', { count: s.orders })}
                  />
                ))}
              </dl>
            )}
          </div>
        ))
      )}
    </HomeBlock>
  );
}

/**
 * What is still to come in, and the part long past its due date, from the ageing view; and the
 * money received this month from Tally's receipts (TC3).
 */
export async function CashBlock({
  cash,
  companies,
  linked,
}: {
  cash: CashOverviewDto;
  companies: Record<number, string>;
  /** Whether the payments due open for the reader. */
  linked: boolean;
}) {
  const t = await getTranslations('home.executive');
  const parts = [
    ...cash.companies.map((c) => ({ key: String(c.entityId), name: companies[c.entityId], ...c })),
    ...(cash.companies.length > 1 ? [{ key: 'group', name: t('group'), ...cash.total }] : []),
  ];
  return (
    <HomeBlock
      id="home-executive-cash"
      title={t('cashHeading')}
      actions={
        linked ? (
          <Button asChild variant="secondary">
            <Link href="/finance/ageing">{t('openAgeing')}</Link>
          </Button>
        ) : undefined
      }
    >
      {parts.map((part) => (
        <div key={part.key} className="@container flex flex-col gap-2">
          <Company show={parts.length > 1} name={part.name} />
          <dl className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
            <Stat label={t('outstanding')} value={formatRupees(part.outstanding)} />
            <Stat
              label={t('beyond', { days: part.beyondDays })}
              value={formatRupees(part.beyond)}
            />
            <Stat label={t('received')} value={formatRupees(part.receivedThisMonth)} />
          </dl>
        </div>
      ))}
    </HomeBlock>
  );
}

/**
 * Each agent's runs this month and its AI spending, per company, with the group's spending; and
 * (AU1) its suggestions people decided in the promotion window, with the share approved as
 * proposed, where the promotion report opens for the viewer.
 */
export async function AgentsBlock({
  agents,
  companies,
}: {
  agents: AgentsOverviewDto;
  companies: Record<number, string>;
}) {
  const t = await getTranslations('home.executive');
  const names = await getTranslations('agents.names');
  const number = 'px-3 py-2 text-right tabular-nums';
  const showCompany = new Set(agents.agents.map((a) => a.entityId)).size > 1;
  const agentName = (a: AgentsOverviewDto['agents'][number]) =>
    showCompany ? `${names(a.agent)}, ${companies[a.entityId] ?? ''}` : names(a.agent);
  // The decisions' columns only where the promotion report opened for the viewer.
  const decisions = agents.agents.some((a) => a.decided !== null);
  const days = agents.decisionDays;
  const share = (a: AgentsOverviewDto['agents'][number]) =>
    a.uneditedShare === null ? '–' : formatShare(a.uneditedShare);
  return (
    <HomeBlock id="home-executive-agents" title={t('agentsHeading')}>
      <div className="@container">
        <dl className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-2">
          <Stat label={t('spendToday')} value={formatRupees(agents.spendToday)} />
          <Stat label={t('spendMonth')} value={formatRupees(agents.spendMonthToDate)} />
        </dl>
      </div>
      {agents.agents.length === 0 ? (
        <EmptyState message={t('agentsEmpty')} />
      ) : (
        <>
          {/* A card per agent on a phone (docs/08-design-system.md §5). */}
          <CardList
            label={t('agentsCaption')}
            items={agents.agents.map((a) => ({
              key: `${a.agent}/${String(a.entityId)}`,
              title: agentName(a),
              fields: [
                {
                  id: 'runs',
                  label: t('runs'),
                  value: formatCount(a.runsMonthToDate),
                  numeric: true,
                },
                {
                  id: 'today',
                  label: t('spendToday'),
                  value: formatRupees(a.spendToday),
                  numeric: true,
                },
                {
                  id: 'month',
                  label: t('spendMonth'),
                  value: formatRupees(a.spendMonthToDate),
                  numeric: true,
                },
                ...(decisions
                  ? [
                      {
                        id: 'decided',
                        label: t('decided', { days }),
                        value: formatCount(a.decided ?? 0),
                        numeric: true,
                      },
                      { id: 'unedited', label: t('unedited'), value: share(a), numeric: true },
                    ]
                  : []),
              ],
            }))}
          />
          <ScrollTable label={t('agentsCaption')} className="hidden md:block">
            <table className="w-full min-w-xl text-sm">
              <caption className="sr-only">{t('agentsCaption')}</caption>
              <thead className="bg-surface-2 text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    {t('agent')}
                  </th>
                  <th scope="col" className={`${number} font-medium`}>
                    {t('runs')}
                  </th>
                  <th scope="col" className={`${number} font-medium`}>
                    {t('spendToday')}
                  </th>
                  <th scope="col" className={`${number} font-medium`}>
                    {t('spendMonth')}
                  </th>
                  {decisions ? (
                    <>
                      <th scope="col" className={`${number} font-medium`}>
                        {t('decided', { days })}
                      </th>
                      <th scope="col" className={`${number} font-medium`}>
                        {t('unedited')}
                      </th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {agents.agents.map((a) => (
                  <tr key={`${a.agent}/${String(a.entityId)}`} className="border-border border-t">
                    <th scope="row" className="px-3 py-2 text-left font-medium">
                      {agentName(a)}
                    </th>
                    <td className={number}>{formatCount(a.runsMonthToDate)}</td>
                    <td className={number}>{formatRupees(a.spendToday)}</td>
                    <td className={number}>{formatRupees(a.spendMonthToDate)}</td>
                    {decisions ? (
                      <>
                        <td className={number}>{formatCount(a.decided ?? 0)}</td>
                        <td className={number}>{share(a)}</td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      )}
    </HomeBlock>
  );
}

/**
 * What waits on the General Manager's team, per company: each figure a count with the oldest (or
 * the first to end), shown only where the manager's grants read it.
 */
export async function ServiceBlock({
  slas,
  companies,
  reservationDays,
  overdueDays,
}: {
  slas: readonly ManagerSlaDto[];
  companies: Record<number, string>;
  reservationDays: number;
  overdueDays: number;
}) {
  const t = await getTranslations('home.manager');
  const figure = (label: string, f: SlaFigureDto | null, ends = false) =>
    f === null
      ? null
      : {
          label,
          value: formatCount(f.count),
          hint:
            f.at === null
              ? t('noneWaiting')
              : t(ends ? 'firstEnds' : 'oldestSince', { date: formatDate(f.at) }),
        };
  return (
    <HomeBlock id="home-manager-service" title={t('serviceHeading')}>
      {slas.map((s) => {
        const figures = [
          figure(t('callbacksDue'), s.callbacksDue),
          figure(t('ordersHeld'), s.ordersHeld),
          figure(t('quotesLapsing'), s.quotesLapsing, true),
          figure(t('reservationsLapsing', { days: reservationDays }), s.reservationsLapsing, true),
          figure(t('purchaseOrdersOverdue', { days: overdueDays }), s.purchaseOrdersOverdue),
          figure(t('ewayBillsMissing'), s.ewayBillsMissing),
          figure(t('vouchersUnlinked'), s.vouchersUnlinked),
        ].flatMap((f) => (f === null ? [] : [f]));
        return (
          <div key={s.entityId} className="@container flex flex-col gap-2">
            <Company show={slas.length > 1} name={companies[s.entityId]} />
            <dl
              aria-label={t('serviceCaption')}
              className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-2 @min-[52rem]:grid-cols-3"
            >
              {figures.map((f) => (
                <Stat key={f.label} label={f.label} value={f.value} hint={f.hint} />
              ))}
            </dl>
          </div>
        );
      })}
    </HomeBlock>
  );
}
