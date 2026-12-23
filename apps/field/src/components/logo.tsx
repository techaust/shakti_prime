import { Image, View } from 'react-native';
import lower from '../../assets/icons/mark-lower.png';
import upper from '../../assets/icons/mark-upper.png';
import { t } from '../i18n';
import { useColors } from '../theme';

const SIDE = 52;

/** The Spark S of the Shakti Prime logo, its two halves in the theme's own two brand colours. */
export function Logo() {
  const colors = useColors();
  const half = { position: 'absolute', width: SIDE, height: SIDE } as const;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('app.logo')}
      style={{ width: SIDE, height: SIDE }}
    >
      <Image source={upper} style={[half, { tintColor: colors.brand }]} />
      <Image source={lower} style={[half, { tintColor: colors['brand-deep'] }]} />
    </View>
  );
}
