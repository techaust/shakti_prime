import { Button } from '@shakti/ui';
import { BarChart } from '@shakti/ui/bar-chart';
import { Figure, Figures, type FigureComparison } from '@shakti/ui/figure';
import { ProjectsIcon } from '@shakti/ui/icons';
import { LineChart } from '@shakti/ui/line-chart';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { cache } from 'react';
import { homeOrdersMonth, homePastDues, homeProjectsLate } from '../../actions/home-day';
import { formatCount } from '../../screens/format-count';
import { addOrders, addPastDue, beside } from '../../screens/home-day';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { projectHref } from '../../screens/projects';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK, PRESS } from './link';
import { readNow } from './reads';
import { ScreenLink } from './screen-link';
import { homeWords, rupees } from './words';

// The Executive's figures (docs/runs/phase7/vs-home.md point 12): orders this month beside last to
// the same day, each company beside the others, the money past its date and the projects past theirs.

const readOrders = cache(homeOrdersMonth);
const readPastDue = cache((section: 'executive' | 'accounts') => homePastDues(section));
const readLate = cache(homeProjectsLate);

const LAKH = 100_000;

export async function OrdersConfirmed({ reach }: { reach: HomeReach }) {
  const months = await readOrders();
  if (!months.ok) return <FailedPart part="orders" failure={firstFailure(months)} />;
  const month = addOrders(months.data);
  if (month === undefined) return null;
  const t = await getTranslations('home.orders');
  const value = beside(Number(month.value.now), Number(month.value.before));
  const orders = beside(month.orders.now, month.orders.before);
  const compare = (
    { sense, went }: typeof value,
    words: { up: string; down: string },
  ): FigureComparison => ({
    text: went === undefined ? t('same') : words[went],
    sense,
    ...(went === undefined ? {} : { went }),
  });
  const points = (days: readonly string[]) =>
    days.map((amount) => ({ value: Number(amount), text: rupees(amount) }));
  const most = Math.max(...[...month.nowByDay, ...month.beforeByDay].map(Number));
  const by = value.by.toFixed(2);
  return (
    <Section
      title={t('title')}
      link={reach.page('executive', 'orders') ? <Link href="/orders">{t('link')}</Link> : undefined}
    >
      <Figures>
        <Figure
          label={t('value')}
          value={rupees(month.value.now)}
          comparison={compare(value, {
            up: t('moreValue', { amount: rupees(by) }),
            down: t('lessValue', { amount: rupees(by) }),
          })}
        />
        <Figure
          label={t('count')}
          value={formatCount(month.orders.now)}
          comparison={compare(orders, {
            up: t('more', { count: formatCount(orders.by) }),
            down: t('fewer', { count: formatCount(orders.by) }),
          })}
        />
      </Figures>
      {most === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <LineChart
          caption={t('caption')}
          summary={t('summary', {
            now: rupees(month.value.now),
            before: rupees(month.value.before),
            day: month.today,
          })}
          steps={month.beforeByDay
            .concat(month.nowByDay.slice(month.beforeByDay.length))
            .map((_, i) => String(i + 1))}
          lines={[{ name: t('thisMonth'), points: points(month.nowByDay) }]}
          before={{ name: t('lastMonth'), points: points(month.beforeByDay) }}
          tickText={(amount) =>
            most >= LAKH
              ? t('lakh', { value: formatCount(amount / LAKH) })
              : t('rupees', { value: formatCount(amount) })
          }
          stepLabel={t('day')}
          tableLabel={t('table')}
          emptyText={t('empty')}
        />
      )}
    </Section>
  );
}

export async function CompaniesTable({ companies }: { companies: Record<number, string> }) {
  const [months, dues, late] = await Promise.all([
    readOrders(),
    readPastDue('executive'),
    readLate(),
  ]);
  if (!months.ok || !dues.ok || !late.ok) {
    return <FailedPart part="companies" failure={firstFailure(months, dues, late)} />;
  }
  const ids = [
    ...new Set([...months.data, ...dues.data, ...late.data].map((x) => x.entityId)),
  ].sort((a, b) => a - b);
  // One company's row would only repeat the figures above it.
  if (ids.length < 2) return null;
  const t = await getTranslations('home.companies');
  const orders = addOrders(months.data);
  const due = addPastDue(dues.data);
  const lateTotal = late.data.reduce((n, l) => n + l.count, 0);
  return (
    <Section title={t('title')}>
      <PlainTable
        caption={t('caption')}
        rows={ids}
        rowKey={(id) => String(id)}
        columns={[
          { id: 'company', header: t('company'), primary: true, cell: (id) => companies[id] ?? '' },
          {
            id: 'orders',
            header: t('orders'),
            phonePlace: 'end',
            align: 'end',
            numeric: true,
            cell: (id) => {
              const own = months.data.find((m) => m.entityId === id);
              return own === undefined ? t('notShown') : rupees(own.toDate.thisMonth.value);
            },
          },
          {
            id: 'pastDue',
            header: t('pastDue'),
            align: 'end',
            numeric: true,
            cell: (id) => {
              const own = dues.data.find((d) => d.entityId === id);
              if (own === undefined) return t('notShown');
              if (own.count === 0) return rupees(own.amount);
              return (
                <Link href={homeListHref('customers_past_due', { entityId: id })} className={LINK}>
                  {rupees(own.amount)}
                </Link>
              );
            },
          },
          {
            id: 'late',
            header: t('late'),
            align: 'end',
            numeric: true,
            cell: (id) => {
              const own = late.data.find((l) => l.entityId === id);
              if (own === undefined) return t('notShown');
              if (own.count === 0) return formatCount(0);
              return (
                <Link href={homeListHref('projects_late', { entityId: id })} className={LINK}>
                  {formatCount(own.count)}
                </Link>
              );
            },
          },
        ]}
        foot={{
          label: t('total'),
          values: {
            orders: orders === undefined ? t('notShown') : rupees(orders.value.now),
            pastDue: due === undefined ? t('notShown') : rupees(due.amount),
            late: formatCount(lateTotal),
          },
        }}
      />
    </Section>
  );
}

/** The money past its date, for the Executive or for Accounts, in the companies of that role. */
export async function MoneyToComeIn({ section }: { section: 'executive' | 'accounts' }) {
  const dues = await readPastDue(section);
  if (!dues.ok) return <FailedPart part="money" failure={firstFailure(dues)} />;
  const due = addPastDue(dues.data);
  const oldest = due?.buckets.at(-1);
  if (due === undefined || oldest === undefined) return null;
  const t = await getTranslations('home.money');
  return (
    <Section title={t('title')}>
      {due.customers === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <>
          <Figures>
            <Figure
              label={t('pastDue')}
              value={rupees(due.amount)}
              action={
                <span className="text-text-muted">{t('customers', { count: due.customers })}</span>
              }
            />
          </Figures>
          <BarChart
            caption={t('caption')}
            summary={
              Number(oldest.amount) > 0
                ? t('summary', { amount: rupees(oldest.amount), days: oldest.from })
                : t('summaryNone', { days: oldest.from })
            }
            nameLabel={t('age')}
            valueLabel={t('amount')}
            bars={due.buckets.map((b) => ({
              id: b.id,
              name:
                b.to === undefined
                  ? t('beyond', { days: b.from })
                  : t('bucket', { from: b.from, to: b.to }),
              value: Number(b.amount),
              text: rupees(b.amount),
            }))}
            emptyText={t('empty')}
          />
          <Button asChild size="sm" variant="secondary" className="mt-1 self-start">
            <Link href={homeListHref('customers_past_due', { figureOf: section })}>{t('who')}</Link>
          </Button>
        </>
      )}
    </Section>
  );
}

/** How many late projects Home names before the list holds the rest. */
const PROJECTS_SHOWN = 3;

export async function LateProjects({ reach }: { reach: HomeReach }) {
  const [late, now] = await Promise.all([readLate(), readNow()]);
  if (!late.ok) return <FailedPart part="stuck" failure={firstFailure(late)} />;
  if (late.data.length === 0) return null;
  const t = await getTranslations('home.stuck');
  const say = await getTranslations('home.waiting');
  const words = await homeWords(now);
  const count = late.data.reduce((n, l) => n + l.count, 0);
  const rows = late.data
    .flatMap((l) => l.rows.map((r) => ({ ...r, entityId: l.entityId })))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, PROJECTS_SHOWN);
  return (
    <Section
      title={t('title')}
      {...(count > rows.length
        ? {
            link: (
              <Link href={homeListHref('projects_late', { figureOf: 'executive' })}>
                {t('link', { count: formatCount(count) })}
              </Link>
            ),
          }
        : {})}
    >
      {count === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <TodoList label={t('title')}>
          {rows.map((r) => (
            <TodoItem
              key={r.id}
              icon={<ProjectsIcon />}
              title={
                <ScreenLink
                  opens={reach.opens(r.entityId, 'projects')}
                  href={projectHref(r.entityId, r.id)}
                  className={PRESS}
                >
                  {words.who(r)}
                </ScreenLink>
              }
              detail={[
                r.step === null ? say('step') : words.step(r.step),
                ...(r.person === null ? [] : [say('owner', { name: r.person.name })]),
              ].join('. ')}
              lateText={say('days', { count: r.days ?? 0 })}
            />
          ))}
        </TodoList>
      )}
    </Section>
  );
}
