import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useTextSize } from '../components/text-size';
import {
  Actions,
  Band,
  Bones,
  Button,
  EmptyState,
  Icon,
  Page,
  Progress,
  Rows,
  Section,
  StateLabel,
  type IconName,
  type StateTone,
} from '../components/ui';
import { dayKey, hourOf, saidWhen, whenOf } from '../dates';
import { t, type MessageKey } from '../i18n';
import { useJobRecords } from '../jobs/job-records';
import type { KeptFrom } from '../navigation/tab-bar';
import { changePlace, changeTitle } from '../sync/change-names';
import { useKept, type KeptChange, type KeptPhoto } from '../sync/kept';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { useSendNow } from '../sync/use-send-now';
import { useUploadStatus } from '../uploads/upload-context';

/** The icon of what a change is about, by its command's area. */
const ICONS: readonly (readonly [string, IconName])[] = [
  ['hr.attendance', 'checkIn'],
  ['finance.expense', 'claims'],
  ['projects.survey', 'survey'],
  ['projects.qc', 'checklist'],
  ['projects.handover', 'sign'],
  ['inventory.dispatch', 'dispatch'],
];
const iconOf = (name: string): IconName =>
  ICONS.find(([area]) => name.startsWith(area))?.[1] ?? 'done';

const BACK = {
  index: 'tabs.today',
  settings: 'tabs.settings',
  conflicts: 'tabs.conflicts',
} as const satisfies Record<string, MessageKey>;

type Standing = KeptChange['standing'] | 'sending';
const STANDINGS: Record<Standing, { key: MessageKey; tone: StateTone; icon: IconName }> = {
  waiting: { key: 'kept.waits', tone: 'neutral', icon: 'waits' },
  sending: { key: 'kept.sending', tone: 'info', icon: 'waits' },
  sent: { key: 'kept.sent', tone: 'success', icon: 'done' },
  toCheck: { key: 'kept.toCheck', tone: 'warning', icon: 'needsYou' },
};

/**
 * What the phone keeps for the office (docs/runs/phase7/vs-field-2.md point 15): each change by
 * what it is and its job, each photo by what it is of, and how far the one being sent now is. All
 * of it is read from the phone. It goes while the app is open, and Send now starts it at once.
 */
export function KeptScreen({
  from = 'index',
  onBack,
  onToCheck,
  shown = true,
  now = () => new Date(),
}: {
  /** The place it was opened from, which its way back names. */
  from?: 'index' | KeptFrom | undefined;
  onBack: () => void;
  onToCheck: () => void;
  /** The router keeps the screen: what was seen to go is off the list the next time. */
  shown?: boolean;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const status = useSyncStatus(engine);
  const { sending: uploading } = useUploadStatus();
  const records = useJobRecords(engine);
  const { read, changes, photos } = useKept(engine, shown);
  const { sending, send } = useSendNow(engine);
  const time = now();
  const waiting = changes.filter((c) => c.standing === 'waiting');
  const nothing = waiting.length === 0 && photos.length === 0;
  const lastSent =
    status.lastSyncedAt === null
      ? t('kept.neverSent')
      : t('kept.lastSent', { when: saidWhen(status.lastSyncedAt, time) });
  const back = { label: t(BACK[from]), onPress: onBack };

  if (!read || !records.read) {
    return (
      <Page title={t('kept.title')} back={back}>
        <Bones label={t('today.reading')} />
      </Page>
    );
  }

  const unsent = new Set(photos.map((p) => p.id));
  const standingOf = (change: KeptChange): Standing => {
    if (change.standing !== 'waiting') return change.standing;
    if (uploading !== null && change.photos.includes(uploading.photoId)) return 'sending';
    // Its photos go first; the changes themselves go together.
    return status.running && !change.photos.some((id) => unsent.has(id)) ? 'sending' : 'waiting';
  };
  const said = (at: string) => (dayKey(at) === dayKey(time) ? hourOf(at) : whenOf(at, time));

  return (
    <Page
      title={t('kept.title')}
      sub={nothing ? lastSent : `${countWords(waiting.length, photos.length)} ${lastSent}`}
      back={back}
      {...(nothing
        ? {}
        : {
            actions: (
              <Actions
                main={
                  <Button
                    label={t(sending ? 'sync.sending' : 'sync.retry')}
                    pending={sending}
                    onPress={send}
                  />
                }
              />
            ),
          })}
    >
      {nothing ? null : sending && !status.offline ? (
        <Band tone="you" title={t('kept.going')} detail={t('kept.goingWhy')} />
      ) : (
        <Band
          tone="plain"
          title={t('kept.safe')}
          detail={t(status.offline ? 'kept.safeOffline' : 'kept.safeOnline')}
        />
      )}
      {changes.length === 0 ? null : (
        <Section title={t('kept.changesTitle')}>
          <Rows label={t('kept.changesTitle')}>
            {changes.map((change) => (
              <KeptRow
                key={change.id}
                icon={iconOf(change.name)}
                title={changeTitle(change, records)}
                lines={[
                  changePlace(change, records),
                  change.photos.length === 0
                    ? said(change.at)
                    : t('kept.madeAt', {
                        at: said(change.at),
                        photos: t('kept.photos', { count: change.photos.length }),
                      }),
                ]}
                standing={standingOf(change)}
              >
                {uploading !== null && change.photos.includes(uploading.photoId) ? (
                  <Sent {...uploading} />
                ) : null}
              </KeptRow>
            ))}
          </Rows>
        </Section>
      )}
      {photos.length === 0 ? null : (
        <Section title={t('kept.photosTitle')}>
          <Rows label={t('kept.photosTitle')}>
            {photos.map((photo) => {
              const change = changes.find((c) => c.photos.includes(photo.id));
              const going = uploading?.photoId === photo.id;
              return (
                <KeptRow
                  key={photo.id}
                  icon="photo"
                  title={t(`kept.purposes.${photo.purpose}`)}
                  lines={[
                    photoLine(
                      photo,
                      change === undefined ? undefined : changePlace(change, records),
                      said,
                    ),
                  ]}
                  standing={going ? 'sending' : 'waiting'}
                >
                  {going && change === undefined ? <Sent {...uploading} /> : null}
                </KeptRow>
              );
            })}
          </Rows>
        </Section>
      )}
      {nothing ? (
        <EmptyState
          title={t('kept.emptyTitle')}
          detail={
            status.toCheck === 0
              ? t('kept.emptyBody')
              : t('kept.emptyCheck', { count: status.toCheck })
          }
          action={
            status.toCheck === 0 ? undefined : { label: t('conflicts.title'), onPress: onToCheck }
          }
        />
      ) : null}
    </Page>
  );
}

/** `2 changes and 1 photo for the office.` */
function countWords(changes: number, photos: number): string {
  const some = t('kept.changes', { count: changes });
  const pictures = t('kept.photos', { count: photos });
  if (changes > 0 && photos > 0) return t('kept.sub', { changes: some, photos: pictures });
  return t('kept.subOne', { what: changes > 0 ? some : pictures });
}

/** What a photo belongs to, and when it was taken. */
const photoLine = (
  photo: KeptPhoto,
  place: string | undefined,
  said: (at: string) => string,
): string =>
  place === undefined
    ? t('kept.notYet', { at: said(photo.takenAt) })
    : t('kept.ofChange', { change: place, at: said(photo.takenAt) });

/** How far the photo being sent now is. */
function Sent({ sent, total }: { sent: number; total: number }) {
  const percent = total === 0 ? 0 : Math.min(100, Math.floor((100 * sent) / total));
  return <Progress done={percent} total={100} words={t('kept.percent', { percent })} />;
}

/** A line of the list: what it is, what it is for, and where it stands. Nothing here is pressed. */
function KeptRow({
  icon,
  title,
  lines,
  standing,
  children,
}: {
  icon: IconName;
  title: string;
  lines: readonly (string | undefined)[];
  standing: Standing;
  children?: ReactNode;
}) {
  const { stacked } = useTextSize();
  const { key, tone, icon: mark } = STANDINGS[standing];
  const under = lines.filter((line) => line !== undefined);
  const label = (
    <StateLabel tone={tone} icon={mark}>
      {t(key)}
    </StateLabel>
  );
  return (
    <View
      accessible
      accessibilityLabel={[title, ...under, t(key)].join(', ')}
      className="flex-row items-start gap-3 border-b border-border py-3"
    >
      <Icon name={icon} color="text-muted" />
      <View className="flex-1 gap-1">
        <View className={stacked ? 'gap-1' : 'flex-row items-start justify-between gap-3'}>
          <Text className="shrink text-body-phone font-medium text-text">{title}</Text>
          {stacked ? null : <View className="shrink-0">{label}</View>}
        </View>
        {under.map((line) => (
          <Text key={line} className="text-body-phone text-text-muted">
            {line}
          </Text>
        ))}
        {stacked ? label : null}
        {children}
      </View>
    </View>
  );
}
