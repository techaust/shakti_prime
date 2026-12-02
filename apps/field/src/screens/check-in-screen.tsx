import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Notice, Screen } from '../components/ui';
import { measure, recordCheckIn, type Position, type TakenPhoto } from '../capture/capture';
import { deviceCapture, type Capture } from '../capture/device';
import { useCaptureRecords } from '../capture/records';
import { t } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';

/** A choice the person taps, read out as selected or not. */
export function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-control justify-center rounded-md border px-3 ${
        selected ? 'border-accent bg-accent-soft' : 'border-border-strong bg-surface'
      }`}
    >
      <Text className="text-body-phone text-text">{label}</Text>
    </Pressable>
  );
}

const time = (at: Date) =>
  at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/**
 * Check in or out (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01): at the office, or at the
 * site of one of the person's jobs, with a selfie and the phone's position. The screen shows the
 * distance to the place and says plainly when the check-in will be marked for review; it is never
 * refused for where it was. With no signal it is kept on the phone and sent later (FLD-01).
 */
export function CheckInScreen({ capture = deviceCapture }: { capture?: Capture }) {
  const engine = useSyncEngine();
  const records = useCaptureRecords(engine);
  const [where, setWhere] = useState<string>('office');
  const [entityId, setEntityId] = useState<number | undefined>(undefined);
  const [position, setPosition] = useState<Position | undefined | 'pending'>('pending');
  const [photo, setPhoto] = useState<TakenPhoto | undefined>(undefined);
  const [camera, setCamera] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ out: boolean; at: Date } | undefined>(undefined);

  const locate = () => {
    setPosition('pending');
    void capture.position().then(setPosition);
  };
  useEffect(locate, [capture]);

  const company = entityId ?? records.companies[0]?.entityId;
  const visit = records.visits.find((v) => v.projectId === where);
  const places =
    visit === undefined
      ? records.places.filter((p) => p.entityId === company)
      : visit.place === null
        ? []
        : [visit.place];
  const measured = typeof position === 'object' ? measure(position, places) : undefined;

  const record = (out: boolean) => {
    if (typeof position !== 'object' || photo === undefined) return;
    const target = visit?.entityId ?? company;
    if (target === undefined) return;
    setSaving(true);
    const at = capture.now();
    const type =
      visit === undefined ? (out ? 'office_out' : 'office_in') : out ? 'site_out' : 'site_in';
    void recordCheckIn(engine, {
      type,
      entityId: target,
      photo,
      position,
      at: at.toISOString(),
      ...(visit === undefined
        ? {}
        : { visit: { projectId: visit.projectId, siteId: visit.siteId } }),
    })
      .then(() => {
        setDone({ out, at });
        setPhoto(undefined);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  if (camera) {
    return (
      <Screen title={t('checkIn.title')}>
        <Body>{t('checkIn.selfieIntro')}</Body>
        <capture.Camera
          facing="front"
          onTaken={(taken) => {
            setPhoto(taken);
            setCamera(false);
          }}
          onCancel={() => {
            setCamera(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t('checkIn.title')}>
      {done === undefined ? null : (
        <Notice tone="info">
          {t(done.out ? 'checkIn.doneOut' : 'checkIn.doneIn', { time: time(done.at) })}
        </Notice>
      )}
      {records.companies.length > 1 && visit === undefined ? (
        <View className="gap-2" accessibilityRole="radiogroup">
          <Body>{t('checkIn.company')}</Body>
          {records.companies.map((c) => (
            <Choice
              key={c.entityId}
              label={c.name}
              selected={c.entityId === company}
              onPress={() => {
                setEntityId(c.entityId);
              }}
            />
          ))}
        </View>
      ) : null}
      <View className="gap-2" accessibilityRole="radiogroup">
        <Body>{t('checkIn.where')}</Body>
        <Choice
          label={t('checkIn.atOffice')}
          selected={visit === undefined}
          onPress={() => {
            setWhere('office');
          }}
        />
        {records.visits.map((v) => (
          <Choice
            key={v.projectId}
            label={t('checkIn.atVisit', { place: v.label === '' ? t('checkIn.aJob') : v.label })}
            selected={v.projectId === where}
            onPress={() => {
              setWhere(v.projectId);
            }}
          />
        ))}
      </View>

      <View className="gap-2 rounded-lg border border-border bg-surface p-4">
        {position === 'pending' ? (
          <Body muted>{t('checkIn.locating')}</Body>
        ) : position === undefined ? (
          <>
            <Notice>{t('checkIn.noPosition')}</Notice>
            <Button variant="secondary" label={t('checkIn.tryAgain')} onPress={locate} />
          </>
        ) : measured?.place == null ? (
          <Body>{visit === undefined ? t('checkIn.noOffice') : t('checkIn.noSitePosition')}</Body>
        ) : (
          <Body>
            {t('checkIn.distance', {
              metres: measured.distanceM ?? 0,
              place: measured.place.name,
            })}
          </Body>
        )}
        {measured?.forReview === true ? (
          <Notice tone="info">{t('checkIn.forReview')}</Notice>
        ) : null}
      </View>

      {photo === undefined ? (
        <Button
          variant="secondary"
          label={t('checkIn.takeSelfie')}
          onPress={() => {
            setCamera(true);
          }}
        />
      ) : (
        <View className="gap-2">
          <Body>{t('checkIn.selfieTaken')}</Body>
          <Button
            variant="secondary"
            label={t('checkIn.retake')}
            onPress={() => {
              setCamera(true);
            }}
          />
        </View>
      )}
      {photo === undefined || typeof position !== 'object' ? (
        <Body muted>{t('checkIn.needs')}</Body>
      ) : null}
      <Button
        label={t('checkIn.checkIn')}
        pending={saving}
        onPress={() => {
          record(false);
        }}
      />
      <Button
        variant="secondary"
        label={t('checkIn.checkOut')}
        pending={saving}
        onPress={() => {
          record(true);
        }}
      />
    </Screen>
  );
}
