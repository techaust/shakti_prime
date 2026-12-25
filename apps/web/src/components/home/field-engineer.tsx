import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { ProjectsIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { homeOwnWork } from '../../actions/home-work';
import { formatCount, formatDate, formatTime } from '../../screens/format';
import { addMoney, minutesToday, weekdayName } from '../../screens/home-day';
import type { HomeReach } from '../../screens/home-waiting';
import { currentVisit, isOn, isOver } from '../../screens/home-work';
import { MY_CLAIMS_HREF, myAttendanceHref } from '../../screens/my-work';
import { projectHref } from '../../screens/projects';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { visitNamer } from './project-manager';
import { readFieldDay, readNow } from './reads';
import { Rest } from './rest';
import { ScreenLink } from './screen-link';
import { homeWords, rupees } from './words';

// The Field Engineer's own parts of Home (docs/runs/phase7/vs-home-work.md point 16): the job of
// this hour and what it needs, the next visits, their month at work and their claims. The work
// itself is done in the field app, so nothing here asks for it.

/** How many visits after today the table names. */
const VISITS = 5;

/** The job of this hour, or the next one today, over the companies. */
export async function readJob() {
  const [days, now] = await Promise.all([readFieldDay(), readNow()]);
  if (!days.ok) return { ok: false as const, failure: firstFailure(days) };
  const marks = days.data.flatMap((d) => d.visits.lane.marks);
  const visit = currentVisit(marks, now);
  const day = days.data.find((d) => d.visits.lane.marks.some((m) => m.id === visit?.id));
  return {
    ok: true as const,
    days: days.data,
    now,
    current:
      visit === undefined || day === undefined
        ? undefined
        : {
            visit,
            entityId: day.entityId,
            /** Undefined where the job's goods and checks are not theirs to read. */
            needs: day.jobs.find((j) => j.projectId === visit.opens),
          },
  };
}

/** "Installation, Bagru, until 13:00", or from when; a plain "Today" with no visit left today. */
export async function jobTitle(): Promise<string> {
  const t = await getTranslations('home.day');
  const job = await readJob();
  if (!job.ok || job.current === undefined) return t('title');
  const { visit } = job.current;
  const words = await homeWords(job.now);
  const place = visit.place ?? visit.name ?? '';
  const what =
    visit.step === null ? place : t('titles.fieldVisit', { step: words.step(visit.step), place });
  if (isOver(visit, job.now)) return t('titles.fieldOver', { visit: what });
  return !isOn(visit, job.now)
    ? t('titles.fieldNext', { visit: what, time: formatTime(visit.startsAt) })
    : visit.endsAt === null || minutesToday(visit.endsAt, job.now) === undefined
      ? t('titles.fieldNow', { visit: what })
      : t('titles.fieldUntil', { visit: what, time: formatTime(visit.endsAt) });
}

/** The main button: the project of that job, where they are among its people. */
export async function OpenJobButton() {
  const job = await readJob();
  if (!job.ok || job.current === undefined || job.current.visit.name === null) return null;
  const t = await getTranslations('home.actions');
  return (
    <Button asChild>
      <Link href={projectHref(job.current.entityId, job.current.visit.opens)}>
        <ProjectsIcon />
        {t('openJob')}
      </Link>
    </Button>
  );
}

/**
 * What the job needs, as facts: the goods that left for it and its checklist; or, where those are
 * not theirs to read, whom to ask, and never that there are none.
 */
export async function JobNeeds() {
  const job = await readJob();
  if (!job.ok) return <FailedPart part="job" failure={job.failure} />;
  // The visits were not theirs to read in any company: that is not a day without one.
  if (job.days.length === 0) return null;
  const t = await getTranslations('home.job');
  if (job.current === undefined) {
    const next = job.days
      .flatMap((d) => d.visits.next)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
    const words = await homeWords(job.now);
    return (
      <section className="flex max-w-form flex-col items-start gap-1">
        <h2 className="text-h3">{t('none')}</h2>
        <p className="text-text-muted">
          {next === undefined
            ? t('noneNext')
            : t('next', { when: words.when(next.startsAt), time: formatTime(next.startsAt) })}
        </p>
      </section>
    );
  }
  const { visit, needs } = job.current;
  const words = await homeWords(job.now);
  const over = isOver(visit, job.now);
  const goods = (needs?.goods ?? []).map((g) => ({
    id: String(g.dispatchNo),
    label: t('goods'),
    value:
      g.deliveredAt !== null
        ? t('goodsThere', { when: words.time(g.deliveredAt) })
        : g.departedAt !== null
          ? t('goodsLeft', { when: words.when(g.departedAt) })
          : t('goodsComing'),
  }));
  const check = needs?.check ?? null;
  return (
    <Section title={t('title')} note={t('note')}>
      <Facts
        layout="stacked"
        items={[
          {
            id: 'customer',
            label: t('customer'),
            value: words.who({ name: visit.name, place: visit.place }),
          },
          ...(over && visit.endsAt !== null
            ? [
                {
                  id: 'visit',
                  label: t('visit'),
                  value: t('over', { time: formatTime(visit.endsAt) }),
                },
              ]
            : []),
          ...(needs === undefined
            ? []
            : [
                ...(goods.length === 0
                  ? [{ id: 'goods', label: t('goods'), value: t('goodsNone') }]
                  : goods),
                {
                  id: 'check',
                  label: t('check'),
                  value:
                    check === null
                      ? t('checkNone')
                      : check.sent === null || check.sent === 'rejected'
                        ? t(check.sent === null ? 'checkToFill' : 'sentBack', {
                            count: check.points,
                          })
                        : t(check.sent === 'signed_off' ? 'checkSigned' : 'checkSent'),
                },
              ]),
        ]}
      />
      {needs === undefined ? <p className="text-text-muted">{t('notShown')}</p> : null}
    </Section>
  );
}

/** The visits after today. */
export async function NextVisits({ reach }: { reach: HomeReach }) {
  const [days, now] = await Promise.all([readFieldDay(), readNow()]);
  if (!days.ok) return <FailedPart part="nextVisits" failure={firstFailure(days)} />;
  const all = days.data
    .flatMap((d) => d.visits.next.map((v) => ({ ...v, entityId: d.entityId })))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const visits = all.slice(0, VISITS);
  const left = days.data.reduce((n, d) => n + d.visits.moreNext, 0) + all.length - visits.length;
  if (visits.length === 0) return null;
  const t = await getTranslations('home.nextVisits');
  const words = await homeWords(now);
  const nameOf = await visitNamer(words);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dayOf = (iso: string) =>
    minutesToday(iso, tomorrow) !== undefined
      ? t('tomorrow')
      : t('on', { weekday: weekdayName(new Date(iso)), date: formatDate(iso) });
  return (
    <Section
      title={t('title')}
      {...(reach.page('field', 'projects')
        ? { link: <Link href="/projects">{t('link')}</Link> }
        : {})}
    >
      <PlainTable
        caption={t('title')}
        rows={visits}
        rowKey={(v) => v.id}
        columns={[
          {
            id: 'visit',
            header: t('visit'),
            primary: true,
            cell: (v) => (
              <ScreenLink
                opens={v.name !== null && reach.opens(v.entityId, 'projects')}
                href={projectHref(v.entityId, v.opens)}
                className={LINK}
              >
                {v.step === null
                  ? words.who({ name: v.name, place: v.place })
                  : nameOf({ ...v, step: v.step })}
              </ScreenLink>
            ),
          },
          ...(visits.some((v) => v.name !== null)
            ? [
                {
                  id: 'customer',
                  header: t('customer'),
                  phoneLabel: null,
                  cell: (v: (typeof visits)[number]) => v.name,
                },
              ]
            : []),
          { id: 'day', header: t('day'), phoneLabel: null, cell: (v) => dayOf(v.startsAt) },
          {
            id: 'time',
            header: t('time'),
            align: 'end',
            numeric: true,
            phonePlace: 'end',
            phoneLabel: null,
            cell: (v) =>
              v.endsAt === null
                ? formatTime(v.startsAt)
                : t('span', { from: formatTime(v.startsAt), to: formatTime(v.endsAt) }),
          },
        ]}
      />
      {left === 0 ? null : (
        <p className="text-text-muted text-body-dense">
          {/* No page holds a person's visits, so there is no way to the rest. */}
          <Rest href={undefined} left={left}>
            {null}
          </Rest>
        </p>
      )}
    </Section>
  );
}

/** The person's own month at work, and the money on its way to them. */
export async function OwnWork({ reach }: { reach: HomeReach }) {
  const own = await homeOwnWork();
  if (!own.ok) return <FailedPart part="ownWork" failure={firstFailure(own)} />;
  const t = await getTranslations('home.ownWork');
  const totals = own.data.flatMap((o) => o.month?.totals ?? []);
  const claims = own.data.flatMap((o) => o.claims ?? []);
  const sum = (key: 'daysPresent' | 'onLeave' | 'waitingReview') =>
    totals.reduce((n, m) => n + m[key], 0);
  // A figure of nothing is left out, and a part with none of them.
  const attendance = (
    [
      ['present', 'daysPresent'],
      ['leave', 'onLeave'],
      ['waits', 'waitingReview'],
    ] as const
  ).flatMap(([id, key]) =>
    sum(key) === 0 ? [] : [{ id, label: t(id), value: formatCount(sum(key)), numeric: true }],
  );
  const money = [
    { id: 'toPay', label: t('toPay'), amount: addMoney(claims.map((c) => c.toPay)) },
    { id: 'waiting', label: t('waiting'), amount: addMoney(claims.flatMap((c) => c.waiting)) },
  ].flatMap(({ amount, ...fact }) =>
    Number(amount) === 0 ? [] : [{ ...fact, value: rupees(amount), numeric: true }],
  );
  return (
    <>
      {attendance.length === 0 ? null : (
        <Section
          title={t('attendance')}
          {...(reach.page('field', 'hr-attendance')
            ? { link: <Link href={myAttendanceHref()}>{t('attendanceLink')}</Link> }
            : {})}
        >
          <Facts items={attendance} />
        </Section>
      )}
      {money.length === 0 ? null : (
        <Section
          title={t('claims')}
          {...(reach.page('field', 'my-expenses')
            ? { link: <Link href={MY_CLAIMS_HREF}>{t('claimsLink')}</Link> }
            : {})}
        >
          <Facts items={money} />
        </Section>
      )}
    </>
  );
}
