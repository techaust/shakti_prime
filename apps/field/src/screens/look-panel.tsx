import { View } from 'react-native';
import { Choice, ChoiceGroup, Tick } from '../components/ui';
import { t } from '../i18n';
import { useLook } from '../theme';

/**
 * How the app looks on this phone: as the phone is set, light or dark, and stronger letters and
 * lines for the sun. Each press shows at once and is kept on the phone, for the sign-in screen too.
 */
export function LookPanel() {
  const { look, choose } = useLook();
  return (
    <View className="gap-3">
      <ChoiceGroup label={t('look.question')}>
        {(['phone', 'light', 'dark'] as const).map((theme) => (
          <Choice
            key={theme}
            label={t(`look.${theme}`)}
            selected={look.theme === theme}
            onPress={() => {
              choose({ theme });
            }}
          />
        ))}
      </ChoiceGroup>
      <Tick
        label={t('look.contrast')}
        detail={t('look.contrastHint')}
        checked={look.contrast === 'high'}
        onPress={() => {
          choose({ contrast: look.contrast === 'high' ? 'standard' : 'high' });
        }}
      />
    </View>
  );
}
