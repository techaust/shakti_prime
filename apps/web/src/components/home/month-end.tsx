import { IncentivesIcon, SalarySheetsIcon, StockIcon } from '@shakti/ui/icons';
import { keepDates } from '@shakti/ui/keep-dates';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { homeAccountsMonth, homeHrMonth } from '../../actions/home-work';
import { alike, daysToMonthEnd } from '../../screens/home-work';
import type { HomeReach } from '../../screens/home-waiting';
import { incentivesHref } from '../../screens/incentives';
import { istDay } from '../../screens/ist';
import { monthNamer } from '../../screens/month-name';
import { firstFailure } from '../../screens/result';
import { salarySheetMonthHref } from '../../screens/salary-sheets';
import { firstDayAfter } from '../../screens/stock-valuation';
import { recordStockHref } from '../../screens/tally-work';
import { formatDate } from '../../screens/format';
import { FailedPart } from './home-part';
import { readNow } from './reads';
import { LineButton } from './waiting';

/**
 * What the month that has just ended still needs, a step a line, and when the present one can be
 * closed (docs/runs/phase7/vs-home-work.md, points 17 and 18). A step that is done says so and has
 * no button; one the person's menu does not open has none either. Where several companies are
 * viewed and the part is of one of them, its title names it: another role's may stand beside it.
 */
export async function MonthEnd({
  section,
  reach,
  companies,
}: {
  section: 'accounts' | 'hr';
  reach: HomeReach;
  companies: Record<number, string>;
}) {
  const [months, now] = await Promise.all([
    section === 'accounts' ? homeAccountsMonth() : homeHrMonth(),
    readNow(),
  ]);
  if (!months.ok) return <FailedPart part="monthEnd" failure={firstFailure(months)} />;
  const [first] = months.data;
  if (first === undefined) return null;
  const t = await getTranslations('home.monthEnd');
  const nameOf = await monthNamer();
  const today = istDay(now);
  const several = months.data.length > 1;
  const steps = months.data.flatMap((m) => {
    const company = companies[m.entityId] ?? '';
    const month = nameOf(m.month);
    const button = (screen: string, href: Route, word: string, what: string): ReactNode =>
      reach.opens(m.entityId, screen) ? (
        <LineButton
          href={href}
          word={word}
          what={several ? t('ofCompany', { step: what, company }) : what}
        />
      ) : undefined;
    const step = (
      id: string,
      icon: ReactNode,
      title: string,
      detail: string,
      action?: ReactNode,
    ) => ({
      id: `${id}-${String(m.entityId)}`,
      icon,
      title,
      detail,
      company,
      action,
    });
    return [
      ...(m.stock === null
        ? []
        : [
            m.stock.months === 0
              ? step('stock', <StockIcon />, t('stock'), t('stockDone', { month }))
              : step(
                  'stock',
                  <StockIcon />,
                  t('stock'),
                  t('stockToRecord', {
                    month: nameOf(m.stock.oldest ?? m.month),
                    more: m.stock.months - 1,
                  }),
                  button(
                    'stock-valuation-checks',
                    recordStockHref(String(m.entityId), m.stock.oldest ?? m.month),
                    t('record'),
                    t('stock'),
                  ),
                ),
          ]),
      ...(m.incentives === null
        ? []
        : [
            step(
              'incentives',
              <IncentivesIcon />,
              t('incentives'),
              m.incentives.confirmed === null
                ? t('incentivesOpen', { month })
                : t(m.incentives.confirmed ? 'incentivesDone' : 'incentivesToConfirm', { month }),
              m.incentives.confirmed === false
                ? button(
                    'hr-incentives',
                    incentivesHref({ company: String(m.entityId), month: m.month }),
                    t('look'),
                    t('incentives'),
                  )
                : undefined,
            ),
          ]),
      ...(m.salarySheet === null
        ? []
        : [
            step(
              'sheet',
              <SalarySheetsIcon />,
              t('sheet'),
              m.salarySheet.madeAt === null
                ? t(section === 'hr' ? 'sheetToMake' : 'sheetAwaited', { month })
                : t('sheetMade', { month, date: formatDate(m.salarySheet.madeAt) }),
              section === 'hr' && m.salarySheet.madeAt === null
                ? button(
                    'hr-salary-sheets',
                    salarySheetMonthHref(m.entityId, m.month),
                    t('make'),
                    t('sheet'),
                  )
                : undefined,
            ),
          ]),
    ];
  });
  if (steps.length === 0) return null;
  const say = await getTranslations('home.waiting');
  /** The companies where a step stands alike, in words: two by name and a count of the rest. */
  const inCompanies = (names: readonly string[]) => {
    const [one = '', two] = names;
    const shown = two === undefined ? one : `${one}, ${two}`;
    return names.length > 2
      ? say('namesMore', { names: shown, count: names.length - 2 })
      : say('names', { names: shown });
  };
  return (
    <Section
      title={
        several || reach.viewed.length === 1
          ? t('title')
          : t('titleOf', { company: companies[first.entityId] ?? '' })
      }
    >
      <p className="text-text-muted text-body-dense">
        {keepDates(
          t('ends', {
            month: nameOf(today.slice(0, 7)),
            count: daysToMonthEnd(today),
            date: formatDate(firstDayAfter(today.slice(0, 7))),
          }),
        )}
      </p>
      <TodoList label={t('title')}>
        {alike(steps).map(({ first, companies: names }) => (
          <TodoItem
            key={first.id}
            icon={first.icon}
            title={first.title}
            detail={several ? `${first.detail} ${inCompanies(names)}` : first.detail}
            {...(first.action === undefined ? {} : { action: first.action })}
          />
        ))}
      </TodoList>
    </Section>
  );
}
