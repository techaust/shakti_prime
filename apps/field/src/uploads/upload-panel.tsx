import { Text, View } from 'react-native';
import { Body, Button } from '../components/ui';
import { t } from '../i18n';
import { useMaybeUploads, useUploadStatus } from './upload-context';

/** How long ago, in plain words: minutes under two hours, then hours under two days, then days. */
export function ageOf(
  fromIso: string,
  now: number,
): { key: 'minutes' | 'hours' | 'days'; count: number } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 60_000));
  if (minutes < 120) return { key: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { key: 'hours', count: hours };
  return { key: 'days', count: Math.floor(hours / 24) };
}

/**
 * F5: beside F2's panel in Settings, the photos still on the phone, how long the oldest has waited,
 * and Send now, which starts the uploader at once. Nothing before sign-in.
 */
export function UploadPanel({ now = () => Date.now() }: { now?: () => number }) {
  const handle = useMaybeUploads();
  const status = useUploadStatus();
  if (handle === undefined) return null;
  const age = status.oldestTakenAt === null ? undefined : ageOf(status.oldestTakenAt, now());
  return (
    <View className="gap-2 rounded-lg border border-border bg-surface p-4">
      <Text accessibilityRole="header" className="text-body-phone font-semibold text-text">
        {t('uploads.heading')}
      </Text>
      <Body>
        {status.waiting === 0
          ? t('uploads.allSent')
          : t('uploads.photosWaiting', { count: status.waiting })}
      </Body>
      {age === undefined ? null : (
        <Body muted>{t(`uploads.oldest.${age.key}`, { count: age.count })}</Body>
      )}
      {status.waiting === 0 ? null : (
        <Button
          variant="secondary"
          label={status.sending === null ? t('uploads.sendNow') : t('uploads.sendingNow')}
          pending={status.sending !== null}
          onPress={() => {
            handle.kick(true);
          }}
        />
      )}
    </View>
  );
}
