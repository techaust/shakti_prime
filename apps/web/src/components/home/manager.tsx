import { BarChart } from '@shakti/ui/bar-chart';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures, type FigureComparison } from '@shakti/ui/figure';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { homePipeline } from '../../actions/home';
import { homePeopleToday, homeWeeks } from '../../actions/home-day';
import { teamAttendanceHref } from '../../screens/attendance';
import { formatCount } from '../../screens/format-count';
import { addPeople, addStages, addWeeks, beside, weekdayName } from '../../screens/home-day';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { istDay } from '../../screens/ist';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { readNow } from './reads';

// The General Manager's figures (docs/runs/phase7/vs-home.md point 12): this week beside last to the
// same day, the open leads by stage, and who is at work.

export async function WeekSoFar({ reach }: { reach: HomeReach }) {
  const [weeks, now] = await Promise.all([homeWeeks(), readNow()]);
  if (!weeks.ok) return <FailedPart part="week" failure={firstFailure(weeks)} />;
  const t = await getTranslations('home.week');
  const week = addWeeks(weeks.data);
  const weekday = weekdayName(now);
  const compare = (figure: { now: number; before: number }): FigureComparison => {
    const { by, sense, went } = beside(figure.now, figure.before);
    const text = went === undefined ? 'same' : went === 'up' ? 'more' : 'fewer';
    return {
      text: t(text, { count: formatCount(by), weekday }),
      sense,
      ...(went === undefined ? {} : { went }),
    };
  };
  const { firstCalls } = week;
  const counted = (['ordersConfirmed', 'visitsDone', 'dispatchesDelivered'] as const).flatMap(
    (key) => {
      const figure = week[key];
      return figure === null ? [] : [{ key, figure }];
    },
  );
  if (counted.length === 0 && firstCalls === null) return null;
  return (
    <Section
      title={t('title')}
      link={reach.page('manager', 'reports') ? <Link href="/reports">{t('link')}</Link> : undefined}
    >
      <Figures>
        {counted.map(({ key, figure }) => (
          <Figure
            key={key}
            label={t(key)}
            value={formatCount(figure.now)}
            comparison={compare(figure)}
          />
        ))}
        {firstCalls === null ? null : (
          <Figure
            label={t('firstCallsInTime')}
            value={t('inTime', { inTime: firstCalls.inTime, of: firstCalls.of })}
            comparison={compare({ now: firstCalls.inTime, before: firstCalls.beforeInTime })}
          />
        )}
      </Figures>
      {week.limitSet === false ? (
        <p className="text-text-muted text-body-dense">{t('noLimit')}</p>
      ) : null}
    </Section>
  );
}

export async function OpenLeads({ reach }: { reach: HomeReach }) {
  const pipelines = await homePipeline('manager');
  if (!pipelines.ok) return <FailedPart part="open" failure={firstFailure(pipelines)} />;
  const t = await getTranslations('home.open');
  const stages = addStages(pipelines.data);
  const total = stages.reduce((n, s) => n + s.leads, 0);
  return (
    <Section
      title={t('title')}
      link={reach.page('manager', 'leads') ? <Link href="/leads">{t('link')}</Link> : undefined}
    >
      <BarChart
        caption={t('caption')}
        summary={t('summary', { count: total })}
        nameLabel={t('stage')}
        valueLabel={t('leads')}
        bars={
          total === 0
            ? []
            : stages.map((s) => ({
                id: s.name,
                name: s.name,
                value: s.leads,
                text: formatCount(s.leads),
              }))
        }
        emptyText={t('empty')}
      />
    </Section>
  );
}

export async function PeopleToday({ reach }: { reach: HomeReach }) {
  const [people, now] = await Promise.all([homePeopleToday(), readNow()]);
  if (!people.ok) return <FailedPart part="people" failure={firstFailure(people)} />;
  const [company, ...others] = people.data;
  if (company === undefined) return null;
  const t = await getTranslations('home.people');
  const sum = addPeople(people.data);
  const day = istDay(now);
  const link =
    others.length > 0 || !reach.opens(company.entityId, 'hr-attendance-team') ? undefined : (
      <Link
        href={teamAttendanceHref({
          company: String(company.entityId),
          date: day,
          month: day.slice(0, 7),
        })}
      >
        {t('link')}
      </Link>
    );
  const rest = (['goneHome', 'onLeave', 'dayOff', 'startsLater', 'noShift'] as const).filter(
    (key) => sum[key] > 0,
  );
  return (
    <Section title={t('title')} {...(link === undefined ? {} : { link })}>
      {sum.total === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <Facts
          items={[
            {
              id: 'atWork',
              label: t('atWork'),
              value: t('ofTotal', { count: sum.atWork, total: sum.total }),
              numeric: true,
            },
            {
              id: 'notIn',
              label: t('notIn'),
              value:
                sum.notIn === 0 ? (
                  formatCount(0)
                ) : (
                  <Link
                    href={homeListHref('people_not_in', { figureOf: 'manager' })}
                    className={LINK}
                    aria-label={t('notInList', { count: sum.notIn })}
                  >
                    {formatCount(sum.notIn)}
                  </Link>
                ),
              numeric: true,
            },
            ...rest.map((key) => ({
              id: key,
              label: t(key),
              value: formatCount(sum[key]),
              numeric: true,
            })),
          ]}
        />
      )}
    </Section>
  );
}
