import { BarChart } from '@shakti/ui/bar-chart';
import { Facts } from '@shakti/ui/facts';
import { VisitScheduleIcon } from '@shakti/ui/icons';
import { join } from '@shakti/ui/join';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { homeScheduleTomorrow, homeStages, homeTeamToday } from '../../actions/home-work';
import { teamAttendanceHref } from '../../screens/attendance';
import { formatCount, formatTime } from '../../screens/format';
import { addPeople } from '../../screens/home-day';
import type { HomeReach } from '../../screens/home-waiting';
import { addLanes, clashesOf, listCompany, visitsOf, type VisitOf } from '../../screens/home-work';
import { istDay } from '../../screens/ist';
import { laneHref, projectsHref } from '../../screens/project-list';
import { firstFailure } from '../../screens/result';
import { scheduleHref, visitDayHref, visitHref } from '../../screens/visit-links';
import { FailedPart } from './home-part';
import { LINK, PRESS } from './link';
import { readNow, readScheduleToday } from './reads';
import { Rest } from './rest';
import { ScreenLink } from './screen-link';
import { LineButton } from './waiting';
import { homeWords, type HomeWords } from './words';

// The Project Manager's own parts of Home (docs/runs/phase7/vs-home-work.md point 15): the clashes
// of today, tomorrow's visits, the subsidy projects by stage and the people at work.

/** How many clashes, and how many visits of tomorrow, Home names before the schedule has the rest. */
const CLASHES = 3;
const VISITS = 6;

/** A visit by where it is and its step: "Chomu, Site survey". */
export async function visitNamer(words: HomeWords) {
  const t = await getTranslations('home.day');
  const waiting = await getTranslations('home.waiting');
  return (v: Pick<VisitOf, 'step' | 'place' | 'name'>) =>
    t('visit', { step: words.step(v.step), place: v.place ?? v.name ?? waiting('customer') });
}

/**
 * Each clash of today that is not over, by whom it is about and the visits it is between, and how
 * many more there are. It opens the schedule on that day, and never says who is free.
 */
export async function Clashes({ reach }: { reach: HomeReach }) {
  const [days, now] = await Promise.all([readScheduleToday(), readNow()]);
  if (!days.ok) return null;
  const clashes = clashesOf(days.data, now);
  const rest = clashes.slice(CLASHES);
  const [firstOfRest] = rest;
  // The day of one company opens; of several companies' clashes no page holds them all.
  const restOpens =
    firstOfRest !== undefined &&
    rest.every((c) => c.entityId === firstOfRest.entityId) &&
    reach.opens(firstOfRest.entityId, 'projects-schedule')
      ? firstOfRest.entityId
      : undefined;
  const t = await getTranslations('home.clash');
  const words = await homeWords(now);
  const nameOf = await visitNamer(words);
  const visitAt = (v: VisitOf) =>
    t('visit', {
      visit: nameOf(v),
      from: words.time(v.startsAt),
      to: words.time(v.endsAt),
    });
  return (
    <>
      {clashes.slice(0, CLASHES).map((clash) => {
        const [first, second, ...others] = clash.visits;
        if (first === undefined) return null;
        const names = clash.names.join(', ');
        const [gone] = clash.visits.flatMap((v) => v.gone ?? []);
        const title =
          second === undefined
            ? t('one', { names, count: clash.names.length })
            : t('several', { names, count: clash.visits.length, people: clash.names.length });
        return (
          <TodoItem
            key={clash.id}
            icon={<VisitScheduleIcon />}
            title={title}
            detail={[
              second !== undefined
                ? t('detail', {
                    first: visitAt(first),
                    second: visitAt(second),
                    more: others.length,
                  })
                : t(gone === undefined ? 'detailOne' : 'detailGone', { visit: visitAt(first) }),
              ...(gone === undefined ? [] : [t(`gone.${gone}`)]),
            ].join(' ')}
            lateText={t('word')}
            {...(reach.opens(clash.entityId, 'projects-schedule')
              ? {
                  action: (
                    <LineButton
                      href={visitDayHref(clash.entityId, first.startsAt)}
                      word={t('open')}
                      what={title}
                    />
                  ),
                }
              : {})}
          />
        );
      })}
      {rest.length === 0 ? null : (
        <TodoItem
          icon={<VisitScheduleIcon />}
          title={t('more', { count: rest.length })}
          detail={t('moreDetail')}
          lateText={t('word')}
          {...(restOpens === undefined
            ? {}
            : {
                action: (
                  <LineButton
                    href={visitDayHref(restOpens, now.toISOString())}
                    word={t('open')}
                    what={t('more', { count: rest.length })}
                  />
                ),
              })}
        />
      )}
    </>
  );
}

/** Tomorrow's visits as the schedule has them, the first hour first. */
export async function Tomorrow({ reach }: { reach: HomeReach }) {
  const [days, now] = await Promise.all([homeScheduleTomorrow(), readNow()]);
  if (!days.ok) return <FailedPart part="tomorrow" failure={firstFailure(days)} />;
  const [company, ...others] = days.data;
  if (company === undefined) return null;
  const t = await getTranslations('home.tomorrow');
  const states = await getTranslations('schedule.states');
  const words = await homeWords(now);
  const nameOf = await visitNamer(words);
  const visits = visitsOf(days.data);
  const shown = visits.slice(0, VISITS);
  const count = days.data.reduce((n, d) => n + d.visits, 0);
  const day = istDay(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const left = count - shown.length;
  const opens = others.length === 0 && reach.opens(company.entityId, 'projects-schedule');
  return (
    <Section
      title={t('title')}
      {...(!opens && (left <= 0 || shown.length === 0)
        ? {}
        : {
            link: (
              <Rest
                href={
                  opens ? scheduleHref({ entityId: company.entityId, tab: 'day', day }) : undefined
                }
                left={left}
              >
                {left > 0 && shown.length > 0
                  ? t('linkAll', { count: formatCount(count) })
                  : t('link')}
              </Rest>
            ),
          })}
    >
      {shown.length === 0 ? (
        // A crew nobody is in yet has a visit all the same, and no row to stand in.
        <p className="text-text-muted">{count === 0 ? t('empty') : t('noCrew', { count })}</p>
      ) : (
        <PlainTable
          caption={t('caption')}
          rows={shown}
          rowKey={(v) => v.id}
          columns={[
            {
              id: 'visit',
              header: t('visit'),
              primary: true,
              cell: (v) => (
                <ScreenLink
                  opens={reach.opens(v.entityId, 'projects-schedule')}
                  href={visitHref(v.entityId, v.id)}
                  className={LINK}
                >
                  {nameOf(v)}
                </ScreenLink>
              ),
            },
            { id: 'customer', header: t('customer'), phoneLabel: null, cell: (v) => v.name },
            {
              id: 'who',
              header: t('who'),
              phoneLabel: null,
              cell: (v) => v.who.join(', '),
            },
            ...(shown.some((v) => v.state === 'proposed')
              ? [
                  {
                    id: 'state',
                    header: t('state'),
                    phoneLabel: null,
                    cell: (v: VisitOf) => states(v.state === 'proposed' ? 'proposed' : 'confirmed'),
                  },
                ]
              : []),
            {
              id: 'time',
              header: t('time'),
              align: 'end',
              numeric: true,
              phonePlace: 'end',
              phoneLabel: null,
              cell: (v) => t('span', { from: formatTime(v.startsAt), to: formatTime(v.endsAt) }),
            },
          ]}
        />
      )}
    </Section>
  );
}

/** The rooftop projects by the stage of their subsidy, each stage the way to its projects. */
export async function Stages({ reach }: { reach: HomeReach }) {
  const boards = await homeStages();
  if (!boards.ok) return <FailedPart part="stages" failure={firstFailure(boards)} />;
  if (boards.data.length === 0) return null;
  const t = await getTranslations('home.stages');
  const names = await getTranslations('subsidy.stages');
  const list = await getTranslations('projects.list');
  const lanes = addLanes(boards.data);
  const count = lanes.reduce((n, l) => n + l.count, 0);
  if (count === 0) return null;
  const whole = listCompany(boards.data, reach, 'projects');
  const query = whole?.company === undefined ? {} : { company: whole.company };
  return (
    <Section
      title={t('title')}
      {...(whole === undefined
        ? {}
        : { link: <Link href={projectsHref('steps', query)}>{t('link')}</Link> })}
    >
      <BarChart
        caption={t('caption')}
        summary={t('summary', { count })}
        nameLabel={t('stage')}
        valueLabel={t('projects')}
        bars={lanes.map((lane) => ({
          id: lane.key ?? 'none',
          name: (
            <ScreenLink
              opens={whole !== undefined}
              href={laneHref({ flow: 'surya_ghar', key: lane.key }, query)}
              className={join(PRESS, 'text-accent-text')}
            >
              {lane.key === null
                ? list('stepsNotStarted')
                : names.has(lane.key as 'survey')
                  ? names(lane.key as 'survey')
                  : lane.title}
            </ScreenLink>
          ),
          value: lane.count,
          text: formatCount(lane.count),
        }))}
        emptyText={t('caption')}
      />
    </Section>
  );
}

/** Who is at work today, in the companies the person runs projects in. */
export async function TeamToday({ reach }: { reach: HomeReach }) {
  const [people, now] = await Promise.all([homeTeamToday(), readNow()]);
  if (!people.ok) return <FailedPart part="people" failure={firstFailure(people)} />;
  const [company, ...others] = people.data;
  if (company === undefined) return null;
  const t = await getTranslations('home.people');
  const sum = addPeople(people.data);
  if (sum.total === 0) return null;
  const rest = (['notIn', 'onLeave', 'dayOff'] as const).filter((key) => sum[key] > 0);
  // Who went home, starts later or has no shift, in one line, so that the lines add up to all.
  const notDue = sum.goneHome + sum.startsLater + sum.noShift;
  return (
    <Section
      title={t('title')}
      {...(others.length > 0 || !reach.opens(company.entityId, 'hr-attendance-team')
        ? {}
        : {
            link: (
              <Link
                href={teamAttendanceHref({
                  company: String(company.entityId),
                  view: 'day',
                  date: istDay(now),
                })}
              >
                {t('link')}
              </Link>
            ),
          })}
    >
      <Facts
        items={[
          {
            id: 'atWork',
            label: t('atWork'),
            value: t('ofTotal', { count: sum.atWork, total: sum.total }),
            numeric: true,
          },
          ...rest.map((key) => ({
            id: key,
            label: t(key),
            value: formatCount(sum[key]),
            numeric: true,
          })),
          ...(notDue === 0
            ? []
            : [{ id: 'notDue', label: t('notDue'), value: formatCount(notDue), numeric: true }]),
        ]}
      />
    </Section>
  );
}
