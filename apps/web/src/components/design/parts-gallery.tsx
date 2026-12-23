import { EmptyState } from '@shakti/ui';
import { BarChart } from '@shakti/ui/bar-chart';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { DayLine } from '@shakti/ui/day-line';
import { FailedState } from '@shakti/ui/failed-state';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures } from '@shakti/ui/figure';
import { Fold } from '@shakti/ui/fold';
import {
  AttendanceIcon,
  BackIcon,
  CallIcon,
  DispatchIcon,
  DoneIcon,
  GoodToKnowIcon,
  ICON_SIZE,
  ItemIcon,
  LeaveIcon,
  NeedsYouIcon,
  NotYoursIcon,
  PapersIcon,
  QuotesIcon,
  StockIcon,
  VisitScheduleIcon,
  WaitsIcon,
  WentWrongIcon,
} from '@shakti/ui/icons';
import { LimitBar } from '@shakti/ui/limit-bar';
import { LineChart, type ChartLine } from '@shakti/ui/line-chart';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { BoardSkeleton, FormSkeleton, ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { StepLine } from '@shakti/ui/step-line';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionLook } from './action-look';
import { BesidePreview } from './beside-preview';
import { Shelf } from './shelf';

const ICONS = [
  ['stock', StockIcon],
  ['item', ItemIcon],
  ['dispatch', DispatchIcon],
  ['visits', VisitScheduleIcon],
  ['leave', LeaveIcon],
  ['attendance', AttendanceIcon],
  ['needsYou', NeedsYouIcon],
  ['waits', WaitsIcon],
  ['done', DoneIcon],
  ['wentWrong', WentWrongIcon],
  ['goodToKnow', GoodToKnowIcon],
  ['notYours', NotYoursIcon],
] as const;
/** Figures of the preview's own, up to crores. */
const COMPANIES = [
  { id: 'supreme', orders: '14', confirmed: '₹48,20,000', due: '₹6,65,000', visits: '9' },
  { id: 'motor', orders: '31', confirmed: '₹2,14,75,000', due: '₹1,24,56,789', visits: '22' },
  { id: 'agro', orders: '8', confirmed: '₹17,60,000', due: '₹0', visits: '12' },
  { id: 'rcref', orders: '3', confirmed: '₹9,40,000', due: '₹2,10,000', visits: '4' },
] as const;
const MONTHS = ['jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;
const at = (hour: number, minute = 0) => hour * 60 + minute;

/** The line of steps and the day line, which take another form where they have less room. */
async function StepsAndDay({ here }: { here: string }) {
  const t = await getTranslations('design.parts');
  const day = {
    from: at(9),
    to: at(18),
    hours: [9, 12, 15, 18].map((hour) => ({ at: at(hour), text: `${String(hour)}:00` })),
    now: { at: at(11, 20), text: t('dayLine.now') },
    emptyText: t('dayLine.empty'),
  };
  const mark = (state: 'done' | 'next' | 'late') => ({ state, stateText: t(`dayLine.${state}`) });
  return (
    <>
      <Shelf title={t('steps')}>
        <StepLine
          label={t('stepsLabel')}
          progressText={t('step.progress')}
          nextText={t('step.nextUp')}
          allLabel={t('step.all')}
          steps={[
            {
              id: 'survey',
              name: t('step.survey'),
              state: 'done',
              stateText: t('step.done'),
              detail: t('step.surveyDay'),
            },
            {
              id: 'dispatch',
              name: t('step.dispatch'),
              state: 'done',
              stateText: t('step.done'),
              detail: t('step.dispatchDay'),
            },
            { id: 'install', name: t('step.install'), state: 'now', stateText: t('step.now') },
            { id: 'check', name: t('step.check'), state: 'next', stateText: t('step.next') },
            { id: 'handover', name: t('step.handover'), state: 'next', stateText: t('step.next') },
          ]}
        />
      </Shelf>

      <Shelf title={t('day')}>
        <DayLine
          {...day}
          label={t('dayLabel')}
          lanes={[
            {
              id: 'visits',
              name: t('dayLine.visits'),
              items: [
                {
                  id: 'survey',
                  text: t('dayLine.survey'),
                  from: at(9),
                  to: at(10, 30),
                  timeText: t('dayLine.surveyTime'),
                  href: here,
                  ...mark('done'),
                },
                {
                  id: 'install',
                  text: t('dayLine.install'),
                  from: at(12),
                  to: at(15, 30),
                  timeText: t('dayLine.installTime'),
                  href: here,
                  ...mark('next'),
                },
              ],
            },
            {
              id: 'dispatch',
              name: t('dayLine.dispatch'),
              items: [
                {
                  id: 'pumps',
                  text: t('dayLine.pumps'),
                  from: at(10),
                  to: at(11),
                  timeText: t('dayLine.pumpsTime'),
                  href: here,
                  ...mark('late'),
                },
                {
                  id: 'panels',
                  text: t('dayLine.panels'),
                  from: at(10, 30),
                  to: at(12),
                  timeText: t('dayLine.panelsTime'),
                  ...mark('next'),
                },
              ],
              more: t('dayLine.more'),
            },
            {
              id: 'papers',
              name: t('dayLine.papers'),
              items: [
                {
                  id: 'pack',
                  text: t('dayLine.pack'),
                  timeText: t('dayLine.packTime'),
                  ...mark('next'),
                },
                {
                  id: 'call',
                  text: t('dayLine.call'),
                  from: at(16),
                  timeText: t('dayLine.callTime'),
                  ...mark('next'),
                },
              ],
            },
            { id: 'checks', name: t('dayLine.checks'), items: [] },
          ]}
        />
        <DayLine {...day} label={t('dayEmptyLabel')} lanes={[]} />
      </Shelf>
    </>
  );
}

/** The rows and the replies of the list beside its chosen item, the same wherever it is drawn. */
const REPLIES = ['chomu', 'bassi', 'ramdev'] as const;

/** Each opened by its own address, as a screen does it, so the browser's Back closes it. */
async function RepliesByAddress({ item }: { item: string | undefined }) {
  const t = await getTranslations('design.parts');
  const open = REPLIES.find((id) => id === item);
  const address = '/design?view=parts';
  return (
    <Shelf title={t('beside')}>
      <BesidePreview
        listLabel={t('besideRow.list')}
        list={
          <BesideRows label={t('besideRow.list')}>
            {REPLIES.map((id) => (
              <BesideRow key={id} id={id} chosen={id === open}>
                <Link href={`${address}&reply=${id}`}>
                  <span className="font-medium">{t(`besideRow.${id}`)}</span>
                  <span className="text-text-muted">{t(`besideRow.${id}Asks`)}</span>
                </Link>
              </BesideRow>
            ))}
          </BesideRows>
        }
        chosen={
          open === undefined
            ? null
            : {
                id: open,
                label: t('besideRow.label', { village: t(`besideRow.${open}`) }),
                body: (
                  <>
                    <h4 className="text-h3">{t(`besideRow.${open}`)}</h4>
                    <p className="text-text-muted">{t(`besideRow.${open}Asks`)}</p>
                    <p>{t(`besideRow.${open}Reply`)}</p>
                    <Facts
                      layout="stacked"
                      items={[{ id: 'email', label: t('fact.email'), value: t('fact.emailValue') }]}
                    />
                  </>
                ),
              }
        }
        back={
          <Link href={address}>
            <BackIcon aria-hidden className={ICON_SIZE.inline} />
            {t('besideRow.back')}
          </Link>
        }
        nothing={<p className="text-text-muted">{t('besideRow.nothing')}</p>}
      />
    </Shelf>
  );
}

/** The small tables, which are cards where they have less room. */
async function Tables({ here }: { here: string }) {
  const t = await getTranslations('design.parts');
  return (
    <Shelf title={t('table')}>
      <PlainTable
        caption={t('tableCaption')}
        rows={(['a', 'b', 'c', 'd'] as const).map((id) => ({
          id,
          order: t(`tableRow.${id}.order`),
          village: t(`tableRow.${id}.village`),
          amount: t(`tableRow.${id}.amount`),
        }))}
        rowKey={(row) => row.id}
        columns={[
          { id: 'order', header: t('tableCol.order'), cell: (row) => row.order },
          { id: 'village', header: t('tableCol.village'), cell: (row) => row.village },
          {
            id: 'amount',
            header: t('tableCol.amount'),
            cell: (row) => row.amount,
            align: 'end',
            numeric: true,
          },
        ]}
        actions={{
          label: t('tableCol.open'),
          cell: (row) => (
            <ActionLook href={here} quiet>
              {t(row.id === 'd' ? 'tableCol.decide' : 'tableCol.open')}
            </ActionLook>
          ),
        }}
        foot={{ label: t('tableTotal'), values: { amount: t('tableTotalValue') } }}
      />
      <PlainTable
        caption={t('companiesCaption')}
        rows={COMPANIES}
        rowKey={(row) => row.id}
        columns={[
          {
            id: 'company',
            header: t('companyCol.company'),
            cell: (row) => t(`company.${row.id}`),
          },
          ...(['orders', 'confirmed', 'due', 'visits'] as const).map((id) => ({
            id,
            header: t(`companyCol.${id}`),
            cell: (row: (typeof COMPANIES)[number]) => row[id],
            align: 'end' as const,
            numeric: true,
          })),
        ]}
      />
    </Shelf>
  );
}

/** The charts, whose names stand beside the lines where they have the room. */
async function Charts() {
  const t = await getTranslations('design.parts');
  const lakh = (values: readonly number[]): ChartLine['points'] =>
    values.map((value) => ({ value, text: t('line.value', { value }) }));
  const months = MONTHS.map((month) => t(`month.${month}`));
  const words = {
    tickText: (value: number) => t('line.value', { value }),
    stepLabel: t('line.month'),
    tableLabel: t('line.figures'),
    emptyText: t('line.empty'),
  };
  return (
    <Shelf title={t('chartParts')}>
      <LineChart
        caption={t('line.caption')}
        summary={t('line.summary')}
        steps={months}
        lines={[
          { name: t('company.motor'), points: lakh([38, 34, 41, 52, 58, 49]) },
          { name: t('company.supreme'), points: lakh([12, 15, 19, 22, 27, 31]) },
          { name: t('company.agro'), points: lakh([9, 14, 8, 16, 12, 18]) },
        ]}
        {...words}
      />
      <LineChart
        caption={t('compare.caption')}
        summary={t('compare.summary')}
        steps={months}
        lines={[{ name: t('compare.thisYear'), points: [...lakh([38, 34, 41, 52, 58]), null] }]}
        before={{ name: t('compare.lastYear'), points: lakh([31, 36, 35, 40, 44, 43]) }}
        {...words}
      />
      <LineChart
        caption={t('line.caption')}
        summary={t('line.summary')}
        steps={months}
        lines={[{ name: t('company.motor'), points: months.map(() => null) }]}
        {...words}
      />
      <BarChart
        caption={t('bar.caption')}
        summary={t('bar.summary')}
        nameLabel={t('bar.village')}
        valueLabel={t('bar.due')}
        bars={(
          [
            ['bagru', 14.2, 11],
            ['chomu', 9.6, 10.4],
            ['dausa', 7.1, 7.1],
            ['ramdev', 5.2, 6],
            ['sikar', 3.4, 0],
            ['dudu', 0, 2],
          ] as const
        ).map(([village, value, before]) => ({
          id: village,
          name: t(`bar.${village}`),
          value,
          text: t('line.value', { value }),
          before: { value: before, text: t('bar.before', { value: before }) },
        }))}
        emptyText={t('bar.empty')}
      />
      <BarChart
        caption={t('bar.caption')}
        summary={t('bar.summary')}
        nameLabel={t('bar.village')}
        valueLabel={t('bar.due')}
        bars={[]}
        emptyText={t('bar.empty')}
      />
    </Shelf>
  );
}

/** The parts whose full form needs the width of a page, above the panels, in the viewer's theme. */
export async function WideParts({ reply }: { reply: string | undefined }) {
  const t = await getTranslations('design.parts');
  return (
    <section aria-labelledby="design-wide" className="flex min-w-0 flex-col gap-6">
      <h2 id="design-wide" className="text-h2 tracking-[-0.01em]">
        {t('wide')}
      </h2>
      <StepsAndDay here="#design-wide" />
      {/* On a phone they are the cards that the panels below show. */}
      <div className="max-md:hidden">
        <Tables here="#design-wide" />
      </div>
      <Charts />
      <RepliesByAddress item={reply} />
    </section>
  );
}

/**
 * The shared parts that need no script, in one theme of the design preview
 * (docs/08-design-system.md §6): the server draws them, so they add nothing to the page's
 * JavaScript. Every figure, place and number is made up (§11.1 rule 3), and the links stay here.
 */
export async function PartsGallery({ panel }: { panel: string }) {
  const t = await getTranslations('design.parts');
  const here = `#design-${panel}`;

  return (
    <>
      <Shelf title={t('icons')}>
        <p className="text-text-muted">{t('iconsNote')}</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {ICONS.map(([name, Icon]) => (
            <li key={name} className="flex min-w-0 items-center gap-2">
              <Icon aria-hidden className={`${ICON_SIZE.menu} text-text-muted shrink-0`} />
              <span className="min-w-0 break-words">{t(`icon.${name}`)}</span>
            </li>
          ))}
        </ul>
      </Shelf>

      <Shelf title={t('tabs')}>
        <PageTabs label={t('tabsLabel')}>
          <PageTab href={here} current count="3">
            {t('tab.items')}
          </PageTab>
          <PageTab href={here}>{t('tab.dispatch')}</PageTab>
          <PageTab href={here} count="2" urgentText={t('tab.papersUrgent')}>
            {t('tab.papers')}
          </PageTab>
        </PageTabs>
      </Shelf>

      <Shelf title={t('bands')}>
        <WaitBand
          tone="you"
          title={t('band.you')}
          detail={t('band.youDetail')}
          action={<ActionLook href={here}>{t('band.release')}</ActionLook>}
        />
        <WaitBand
          tone="others"
          title={t('band.others')}
          detail={t('band.othersDetail')}
          who={t('band.who')}
        />
        <WaitBand
          tone="failed"
          title={t('band.failed')}
          detail={t('band.failedDetail')}
          action={
            <ActionLook href={here} quiet>
              {t('band.sendEmail')}
            </ActionLook>
          }
        />
        <NoticeBand tone="failed" title={t('band.notSaved')} detail={t('band.notSavedDetail')} />
        <NoticeBand tone="done" title={t('band.saved')} detail={t('band.savedDetail')} />
        <NoticeBand tone="plain" title={t('band.plain')} detail={t('band.plainDetail')} />
      </Shelf>

      <Shelf title={t('section')}>
        <Section
          level={3}
          title={t('sectionName')}
          note={t('sectionNote')}
          link={<a href={here}>{t('sectionLink')}</a>}
        >
          <Facts
            items={[
              {
                id: 'limit',
                label: t('fact.limit'),
                value: t('fact.limitValue'),
                numeric: true,
              },
              { id: 'terms', label: t('fact.terms'), value: t('fact.termsValue') },
              { id: 'village', label: t('fact.village'), value: t('fact.villageValue') },
              { id: 'email', label: t('fact.email'), value: t('fact.emailValue') },
            ]}
          />
          <Facts
            layout="stacked"
            items={[
              { id: 'address', label: t('fact.address'), value: t('fact.addressValue') },
              { id: 'email', label: t('fact.email'), value: t('fact.emailValue') },
            ]}
          />
        </Section>
      </Shelf>

      <Shelf title={t('figures')}>
        <Figures>
          <Figure
            label={t('figure.due')}
            value={t('figure.dueValue')}
            comparison={{ text: t('figure.dueThan'), sense: 'worse', went: 'up' }}
          />
          <Figure
            label={t('figure.book')}
            value={t('figure.bookValue')}
            comparison={{ text: t('figure.bookThan'), sense: 'better', went: 'up' }}
          />
          <Figure
            label={t('figure.orders')}
            value={t('figure.ordersValue')}
            comparison={{ text: t('figure.ordersThan'), sense: 'better', went: 'up' }}
          />
          <Figure
            label={t('figure.visits')}
            value={t('figure.visitsValue')}
            comparison={{ text: t('figure.visitsThan'), sense: 'same' }}
          />
          <Figure
            label={t('figure.unpriced')}
            value={t('figure.unpricedValue')}
            action={
              <a href={here} className="text-accent-text font-medium underline underline-offset-4">
                {t('figure.setPrices')}
              </a>
            }
          />
        </Figures>
      </Shelf>

      <Shelf title={t('todo')}>
        <TodoList label={t('todoLabel')}>
          <TodoItem
            icon={<CallIcon />}
            title={t('todoItem.call')}
            detail={t('todoItem.callDetail')}
            lateText={t('todoItem.callLate')}
            action={<ActionLook href={here}>{t('todoItem.callAction')}</ActionLook>}
          />
          <TodoItem
            icon={<PapersIcon />}
            title={t('todoItem.papers')}
            detail={t('todoItem.papersDetail')}
            action={
              <ActionLook href={here} quiet>
                {t('todoItem.papersAction')}
              </ActionLook>
            }
          />
        </TodoList>
      </Shelf>

      <StepsAndDay here={here} />

      <Tables here={here} />
      <Charts />

      <Shelf title={t('limits')}>
        <LimitBar
          label={t('limit.credit')}
          text={t('limit.creditText', { of: t('figure.bookValue') })}
          value={[
            { id: 'owes', name: t('limit.owes'), value: 12_456_789, text: t('figure.dueValue') },
            { id: 'since', name: t('limit.since'), value: 32_000_000, text: t('limit.sinceText') },
          ]}
          limit={214_000_000}
          overText=""
        />
        <LimitBar
          label={t('limit.travel')}
          text={t('limit.travelText')}
          value={11_200}
          limit={10_000}
          overText={t('limit.travelOver')}
        />
        <LimitBar
          label={t('limit.calls')}
          text={t('limit.callsText')}
          value={12}
          goal={30}
          metText={t('limit.visitsMet')}
        />
        <LimitBar
          label={t('limit.visits')}
          text={t('limit.visitsText')}
          value={9}
          goal={8}
          metText={t('limit.visitsMet')}
        />
      </Shelf>

      <Shelf title={t('folds')}>
        <p>
          <a
            href={`#fold-${panel}`}
            className="text-accent-text font-medium underline underline-offset-4"
          >
            {t('fold.link')}
          </a>
        </p>
        <Fold title={t('fold.rates')} count={t('fold.count')}>
          <ul className="flex flex-col gap-1">
            <li id={`fold-${panel}`} className="scroll-mt-20">
              {t('fold.july')}
            </li>
            <li>{t('fold.april')}</li>
          </ul>
        </Fold>
        <Fold title={t('fold.open')} open>
          <p>{t('fold.openDetail')}</p>
        </Fold>
      </Shelf>

      <Shelf title={t('states')}>
        <EmptyState
          icon={<QuotesIcon />}
          title={t('emptyName')}
          message={t('emptyDetail')}
          action={<ActionLook href={here}>{t('emptyAction')}</ActionLook>}
        />
        <FailedState
          title={t('failedName')}
          detail={t('failedDetail')}
          action={
            <ActionLook href={here} quiet>
              {t('failedAction')}
            </ActionLook>
          }
        />
        <ListSkeleton label={t('loading.list')} rows={2} />
        <RecordSkeleton label={t('loading.record')} />
        <FormSkeleton label={t('loading.form')} fields={2} />
        <BoardSkeleton label={t('loading.board')} />
      </Shelf>
    </>
  );
}
