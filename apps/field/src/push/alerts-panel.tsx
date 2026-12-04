import { Text, View } from 'react-native';
import { Body, Button } from '../components/ui';
import { t } from '../i18n';
import { useAlerts } from './alerts-context';

/**
 * F5: where alerts stand on this phone, in Settings: on; off, with Turn on alerts; or not set up
 * yet on a build with no Firebase project (until the final phase).
 */
export function AlertsPanel() {
  const { state, turnOn } = useAlerts();
  if (state.kind === 'unknown') return null;
  return (
    <View className="gap-2 rounded-lg border border-border bg-surface p-4">
      <Text accessibilityRole="header" className="text-body-phone font-semibold text-text">
        {t('alerts.heading')}
      </Text>
      <Body muted>{t('alerts.why')}</Body>
      <Body>
        {state.kind === 'on'
          ? t('alerts.on')
          : state.kind === 'off'
            ? t('alerts.off')
            : t('alerts.notSetUp')}
      </Body>
      {state.kind === 'off' ? (
        <Button variant="secondary" label={t('alerts.turnOn')} onPress={turnOn} />
      ) : null}
    </View>
  );
}
