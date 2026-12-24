import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FormLost } from '../capture/not-kept';
import {
  ActionRow,
  Actions,
  Bones,
  Button,
  EmptyState,
  Icon,
  OpenRow,
  Page,
  Rows,
  Section,
  StateLabel,
} from '../components/ui';
import { DayLine, DayNow, DayStop } from '../components/day-line';
import { dayKey, dayOf, hourOf, namedDay } from '../dates';
import { t } from '../i18n';
import { hasDirections, openDirections } from '../navigation/maps';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { todaysVisits, useJobRecords, type JobRecords } from './job-records';
import type { JobSection } from './job-screen';
import { jobName, visitName } from './names';
import { nextWork, onTheWay, passedVisits, sentBack } from './next-work';

type Project = JobRecords['projects'][number];
type Visit = ReturnType<typeof todaysVisits>[number];

const MINUTE_MS = 60_000;

/** The hour now, looked at again each minute, so that the sun does not stand still. */
function useNow(now: () => Date): Date {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      tick((n) => n + 1);
    }, MINUTE_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now();
}

/** What a visit's job still asks for, in a line, or nothing when the phone sees nothing to do. */
function workLine(records: JobRecords, slot: Visit['slot'], now: Date): string | undefined {
  const next = nextWork(records, slot.projectId, now);
  // Another visit to the job, of a day that has passed, has a line of its own.
  if (next === undefined || (next.kind === 'visitDone' && next.slot.id !== slot.id)) {
    return undefined;
  }
  if (next.kind === 'closed') {
    return next.state !== 'on_hold'
      ? t(`nextWork.${next.state}`)
      : next.reason === null
        ? t('nextWork.onHoldPlain')
        : t('nextWork.onHold', { reason: next.reason });
  }
  if (next.kind === 'waits') {
    return next.for.on === 'decision' || next.for.on === 'material'
      ? t(`nextWork.waits.${next.for.on}`)
      : undefined;
  }
  return t('today.toDo', { work: t(`nextWork.toDo.${next.kind}`) });
}

/** Where the person stands at the present hour: on the way, in a visit, late in it, or done. */
function nowWords(next: Visit | undefined, now: Date): string {
  if (next === undefined) return t('today.nowAllDone');
  const { slot, project } = next;
  if (Date.parse(slot.startsAt) > now.getTime()) {
    // Only what the office planned; the app works out no travel of its own.
    if (slot.travelMin === null || slot.travelMin === 0) return t('today.now');
    return project?.village == null
      ? t('today.nowTravelThere', { count: slot.travelMin })
      : t('today.nowTravel', { count: slot.travelMin, place: project.village });
  }
  return t(Date.parse(slot.endsAt) > now.getTime() ? 'today.nowVisit' : 'today.nowOver', {
    end: hourOf(slot.endsAt),
  });
}

/**
 * Today (docs/03-roadmap-appendix/phase4.md §8.4, PRD FLD-01): the day's visits as a line down the
 * screen with the sun at the present hour, the next one in a box and the way to it under the thumb;
 * then what waits for the person, a visit of a day that has passed too, and their other live jobs, which are reached from nowhere else.
 * It works from what the phone holds; with no signal one strip says how much is kept. It says there
 * is no visit only once the phone has read what it holds and the office has sent it.
 */
export function TodayScreen({
  onOpenJob,
  onOpenWork = () => undefined,
  onOpenKept = () => undefined,
  offline = false,
  now = () => new Date(),
}: {
  onOpenJob: (projectId: string) => void;
  onOpenWork?: (projectId: string, section: JobSection) => void;
  /** Where what waits on the phone is listed. */
  onOpenKept?: () => void;
  /** The session could not reach the office (F1's notice). */
  offline?: boolean;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const records = useJobRecords(engine);
  const status = useSyncStatus(engine);
  const time = useNow(now);
  const visits = todaysVisits(records, time);
  const next = visits.find((v) => !v.done);
  const waiting = records.projects
    .filter((p) => p.state === 'active')
    .sort((a, b) => a.projectNo.localeCompare(b.projectNo))
    .map((project) => ({
      project,
      back: sentBack(records, project),
      deliveries: onTheWay(records, project),
      passed: passedVisits(records, project.id, time),
    }))
    .filter(({ back, deliveries, passed }) => back.length + deliveries.length + passed.length > 0);
  const visited = new Set(visits.map((v) => v.slot.projectId));
  const others = records.projects
    .filter((p) => (p.state === 'active' || p.state === 'on_hold') && !visited.has(p.id))
    .sort((a, b) => a.projectNo.localeCompare(b.projectNo));
  const nothing = visits.length === 0 && waiting.length === 0 && others.length === 0;
  const read = records.read && !(nothing && status.lastSyncedAt === null);

  const waits =
    waiting.length === 0 ? null : (
      <Section title={t('today.waitsTitle')}>
        <Rows label={t('today.waitsTitle')}>
          {waiting.map((w) => (
            <WaitsForYou
              key={w.project.id}
              {...w}
              now={time}
              onOpenJob={onOpenJob}
              onOpenWork={onOpenWork}
            />
          ))}
        </Rows>
      </Section>
    );

  return (
    <Page
      title={t('today.title')}
      sub={namedDay(time)}
      actions={
        next === undefined ? undefined : (
          <NextVisitActions records={records} next={next} now={time} onOpenJob={onOpenJob} />
        )
      }
    >
      {offline || status.offline ? <NoSignal waiting={status.waiting} onOpen={onOpenKept} /> : null}
      <FormLost engine={engine} />
      {!read ? (
        !records.read || status.running ? (
          <Bones label={t('today.reading')} />
        ) : (
          <EmptyState title={t('today.notReachedTitle')} detail={t('today.notReached')} />
        )
      ) : (
        <>
          {/* With no visit today, what waits is the next work. */}
          {visits.length === 0 ? (
            <>
              {waits}
              <NoVisits records={records} now={time} onOpenJob={onOpenJob} />
            </>
          ) : (
            <>
              <Day records={records} visits={visits} now={time} onOpenJob={onOpenJob} />
              {waits}
            </>
          )}
          {others.length === 0 ? null : (
            <Section title={t('today.otherJobs')}>
              <Rows label={t('today.otherJobs')}>
                {others.map((p) => (
                  <OpenRow
                    key={p.id}
                    title={jobName(p)}
                    number={p.projectNo}
                    state={
                      p.state === 'on_hold'
                        ? {
                            words: t('jobs.state.on_hold'),
                            label: (
                              <StateLabel tone="warning" icon="waits">
                                {t('jobs.state.on_hold')}
                              </StateLabel>
                            ),
                          }
                        : undefined
                    }
                    hint={t('today.open')}
                    onPress={() => {
                      onOpenJob(p.id);
                    }}
                  />
                ))}
              </Rows>
            </Section>
          )}
        </>
      )}
    </Page>
  );
}

/** With no signal: that the day goes on, how many changes are kept, and the way to them. */
function NoSignal({ waiting, onOpen }: { waiting: number; onOpen: () => void }) {
  const kept = waiting === 0 ? t('today.nothingKept') : t('today.kept', { count: waiting });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('today.noSignal')}. ${kept}`}
      accessibilityHint={t('today.openKept')}
      onPress={onOpen}
      className="min-h-control flex-row items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 active:bg-surface-3"
    >
      <Icon name="noSignal" color="text-muted" />
      <View className="flex-1">
        <Text className="text-body-phone font-semibold text-text">{t('today.noSignal')}</Text>
        <Text className="text-body-phone text-text-muted">{kept}</Text>
      </View>
      <Icon name="open" color="text-muted" size={16} />
    </Pressable>
  );
}

/**
 * The next visit's two buttons: the way there, the main one until the visit starts, and its job,
 * the main one from then on, or where the phone does not know the way.
 */
function NextVisitActions({
  records,
  next,
  now,
  onOpenJob,
}: {
  records: JobRecords;
  next: Visit;
  now: Date;
  onOpenJob: (projectId: string) => void;
}) {
  const { slot, project } = next;
  const site = records.sites.find((s) => s.id === project?.siteId);
  const known = site !== undefined && hasDirections(site);
  const jobFirst = !known || Date.parse(slot.startsAt) <= now.getTime();
  const place = jobName(project);
  const job = (
    <Button
      variant={jobFirst ? 'primary' : 'secondary'}
      label={t('today.open')}
      name={t('today.openJobOf', { place })}
      onPress={() => {
        onOpenJob(slot.projectId);
      }}
    />
  );
  if (!known) return <Actions main={job} />;
  const directions = (
    <Button
      variant={jobFirst ? 'secondary' : 'primary'}
      icon="directions"
      label={t('jobs.directions')}
      name={t('today.directionsTo', { place })}
      onPress={() => void openDirections(site)}
    />
  );
  return jobFirst ? (
    <Actions main={job} other={directions} />
  ) : (
    <Actions main={directions} other={job} />
  );
}

/** Parts said one after another; one that is a sentence keeps its own stop. */
const spoken = (parts: readonly string[]): string =>
  parts
    .filter((part) => part !== '')
    .reduce((said, part) => `${said}${said.endsWith('.') ? ' ' : ', '}${part}`);

/** The day's visits on their line, with the sun between those begun and those to come. */
function Day({
  records,
  visits,
  now,
  onOpenJob,
}: {
  records: JobRecords;
  visits: readonly Visit[];
  now: Date;
  onOpenJob: (projectId: string) => void;
}) {
  const next = visits.find((v) => !v.done);
  const begun = visits.filter((v) => Date.parse(v.slot.startsAt) <= now.getTime());
  const later = visits.slice(begun.length);
  const stop = (visit: Visit, last: boolean) => {
    const { slot, project, step, done } = visit;
    const title = [visitName(slot, step), project?.village ?? '']
      .filter((v) => v !== '')
      .join(', ');
    const who = project?.customerName ?? project?.projectNo ?? '';
    const doneAt =
      slot.doneAt === null
        ? t('today.doneToday', { who })
        : t('today.doneAt', { who, time: hourOf(slot.doneAt) });
    const work = visit === next ? workLine(records, slot, now) : undefined;
    const lines = done ? [doneAt] : [who, work ?? ''].filter((v) => v !== '');
    const hour = hourOf(slot.startsAt);
    return (
      <DayStop
        key={slot.id}
        hour={hour}
        state={done ? 'done' : visit === next ? 'next' : 'later'}
        title={title}
        lines={lines}
        words={spoken([hour, title, ...lines, project?.projectNo ?? ''])}
        hint={t('today.open')}
        last={last}
        onPress={() => {
          onOpenJob(slot.projectId);
        }}
      />
    );
  };
  return (
    <DayLine label={t('today.visitsTitle')}>
      {begun.map((visit) => stop(visit, false))}
      <DayNow hour={hourOf(now)} words={nowWords(next, now)} last={later.length === 0} />
      {later.map((visit, i) => stop(visit, i === later.length - 1))}
    </DayLine>
  );
}

/** A day with no visit: when the next one is, from the days the phone holds, and its job. */
function NoVisits({
  records,
  now,
  onOpenJob,
}: {
  records: JobRecords;
  now: Date;
  onOpenJob: (projectId: string) => void;
}) {
  const [slot] = records.slots
    .filter((s) => s.state !== 'done' && dayKey(s.startsAt) > dayKey(now))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const project: Project | undefined = records.projects.find((p) => p.id === slot?.projectId);
  if (slot === undefined || project === undefined) {
    return <EmptyState title={t('today.emptyTitle')} detail={t('today.emptyBody')} />;
  }
  return (
    <EmptyState
      title={t('today.emptyTitle')}
      detail={t('today.nextVisit', {
        day: dayOf(slot.startsAt),
        time: hourOf(slot.startsAt),
        who: jobName(project),
      })}
      action={{
        label: t('today.openThatJob'),
        onPress: () => {
          onOpenJob(slot.projectId);
        },
      }}
    />
  );
}

/** What came back, what is on its way and a visit left open, for one job: each opened at once. */
function WaitsForYou({
  project,
  back,
  deliveries,
  passed,
  now,
  onOpenJob,
  onOpenWork,
}: {
  project: Project;
  back: ReturnType<typeof sentBack>;
  deliveries: ReturnType<typeof onTheWay>;
  passed: ReturnType<typeof passedVisits>;
  now: Date;
  onOpenJob: (projectId: string) => void;
  onOpenWork: (projectId: string, section: JobSection) => void;
}) {
  const place = jobName(project);
  const why = (reason: string | null) =>
    reason === null
      ? t('today.sentBackPlain', { place })
      : t('today.sentBackWhy', { place, reason });
  const left = (at: string | null) =>
    at === null
      ? t('today.leftPlain', { place })
      : dayKey(at) === dayKey(now)
        ? t('today.leftToday', { place, time: hourOf(at) })
        : t('today.leftAt', { place, when: dayOf(at) });
  return (
    <>
      {back.map(({ step, reason }) => (
        <ActionRow
          key={step.id}
          icon="checklist"
          late
          title={t('today.sentBack')}
          detail={why(reason)}
          action={{
            label: t('today.openRow'),
            name: t('today.openSentBack', { place }),
            onPress: () => {
              onOpenWork(project.id, { kind: 'checklist', stepKey: step.key });
            },
          }}
        />
      ))}
      {deliveries.map((d) => (
        <ActionRow
          key={d.id}
          icon="dispatch"
          title={t('today.onTheWay')}
          detail={left(d.departedAt)}
          action={{
            label: t('today.openRow'),
            name: t('today.openDelivery', { place }),
            onPress: () => {
              onOpenWork(project.id, { kind: 'material' });
            },
          }}
        />
      ))}
      {passed.map((slot) => (
        <ActionRow
          key={slot.id}
          icon="today"
          late
          title={t('today.visitLeft')}
          detail={t('today.visitWasOn', { place, day: dayOf(slot.startsAt) })}
          action={{
            label: t('today.openRow'),
            name: t('today.openJobOf', { place }),
            onPress: () => {
              onOpenJob(project.id);
            },
          }}
        />
      ))}
    </>
  );
}
