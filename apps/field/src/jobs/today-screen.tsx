import type { SyncScheduleSlotRecord } from '@shakti/contracts';
import { Pressable, Text, View } from 'react-native';
import { FormLost } from '../capture/not-kept';
import { Body, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { istTime, todaysVisits, useJobRecords, type JobRecords } from './job-records';

/** A step's name: the Executive's words, or the default step's from the catalogue. */
export function stepName(step: { key: string; title: string | null } | undefined): string {
  if (step === undefined) return '';
  if (step.title !== null) return step.title;
  const key = `jobs.stepNames.${step.key}` as MessageKey;
  const named = t(key);
  return named === key ? step.key : named;
}

/** What a visit is for: its step's name, or the subsidy stage's for a PM Surya Ghar project. */
function visitName(
  slot: Pick<SyncScheduleSlotRecord, 'subsidyStage'>,
  step: { key: string; title: string | null } | undefined,
): string {
  return slot.subsidyStage === null ? stepName(step) : t(`jobs.stageNames.${slot.subsidyStage}`);
}

/** A job's place, as the person reads it: the customer's village, or the project number. */
function place(records: JobRecords, projectId: string): string {
  const project = records.projects.find((p) => p.id === projectId);
  if (project === undefined) return '';
  return [project.customerName, project.village].filter((v) => v !== null).join(', ');
}

/**
 * Today (docs/03-roadmap-appendix/phase4.md §8.4, PRD FLD-01): the day's visits in time order,
 * each with its project, customer, village and step, then the person's other live jobs; each
 * opens the job. It works offline from what the phone holds; F1's notice says when it is. It says
 * nothing is planned only once the phone has read what it holds and the office has sent it.
 */
export function TodayScreen({
  onOpenJob,
  offline = false,
  now = () => new Date(),
}: {
  onOpenJob: (projectId: string) => void;
  /** The session could not reach the office (F1's notice). */
  offline?: boolean;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const records = useJobRecords(engine);
  const { lastSyncedAt } = useSyncStatus(engine);
  const visits = todaysVisits(records, now());
  const visited = new Set(visits.map((v) => v.slot.projectId));
  const others = records.projects
    .filter((p) => (p.state === 'active' || p.state === 'on_hold') && !visited.has(p.id))
    .sort((a, b) => a.projectNo.localeCompare(b.projectNo));

  return (
    <Screen title={t('today.title')}>
      {offline ? <Notice tone="info">{t('today.offline')}</Notice> : null}
      <FormLost engine={engine} />
      {!records.read ? (
        <Body muted>{t('today.reading')}</Body>
      ) : visits.length === 0 && others.length === 0 && lastSyncedAt === null ? (
        <Body muted>{t('today.notReached')}</Body>
      ) : visits.length === 0 && others.length === 0 ? (
        <View className="gap-2 rounded-lg border border-border bg-surface p-6">
          <Body>{t('today.emptyTitle')}</Body>
          <Body muted>{t('today.emptyBody')}</Body>
        </View>
      ) : (
        <>
          <Text accessibilityRole="header" className="text-h2 font-semibold text-text">
            {t('today.visitsTitle')}
          </Text>
          {visits.length === 0 ? <Body muted>{t('today.noVisits')}</Body> : null}
          {visits.map(({ slot, project, step, done }) => (
            <JobRow
              key={slot.id}
              title={`${t('today.visitTime', { start: istTime(slot.startsAt), end: istTime(slot.endsAt) })} · ${project?.projectNo ?? ''}`}
              lines={[place(records, slot.projectId), visitName(slot, step)]}
              badge={done ? t('today.visitDone') : undefined}
              onPress={() => {
                onOpenJob(slot.projectId);
              }}
            />
          ))}
          <Text accessibilityRole="header" className="text-h2 font-semibold text-text">
            {t('today.otherJobs')}
          </Text>
          {others.length === 0 ? <Body muted>{t('today.noJobs')}</Body> : null}
          {others.map((p) => (
            <JobRow
              key={p.id}
              title={p.projectNo}
              lines={[place(records, p.id), t(`jobs.state.${p.state}`)]}
              onPress={() => {
                onOpenJob(p.id);
              }}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

function JobRow({
  title,
  lines,
  badge,
  onPress,
}: {
  title: string;
  lines: string[];
  badge?: string | undefined;
  onPress: () => void;
}) {
  const shown = lines.filter((l) => l !== '');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, ...shown, badge].filter((v) => v !== undefined).join(', ')}
      accessibilityHint={t('today.open')}
      onPress={onPress}
      className="min-h-control gap-1 rounded-lg border border-border bg-surface p-4"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-body-phone font-medium text-text">{title}</Text>
        {badge === undefined ? null : <Text className="text-caption text-success">{badge}</Text>}
      </View>
      {shown.map((line) => (
        <Text key={line} className="text-body-phone text-text-muted">
          {line}
        </Text>
      ))}
    </Pressable>
  );
}
