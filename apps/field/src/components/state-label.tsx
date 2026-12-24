import { Text, View } from 'react-native';
import { Icon, type IconName } from './icon';

export type StateTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

/**
 * Where a thing stands, in a word (the kit's `StatusBadge`), always with its icon, so that its
 * colour is never the only sign.
 */
export function StateLabel({
  tone,
  icon,
  children,
}: {
  tone: StateTone;
  icon: IconName;
  children: string;
}) {
  return (
    <View
      className={`flex-row items-center gap-1 self-start rounded-sm px-2 py-1 ${
        tone === 'success'
          ? 'bg-success-soft'
          : tone === 'warning'
            ? 'bg-warning-soft'
            : tone === 'danger'
              ? 'bg-danger-soft'
              : tone === 'info'
                ? 'bg-info-soft'
                : 'bg-surface-2'
      }`}
    >
      <Icon name={icon} color={tone === 'neutral' ? 'text-muted' : tone} size={14} />
      <Text
        className={`shrink text-caption font-medium ${
          tone === 'success'
            ? 'text-success'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'danger'
                ? 'text-danger'
                : tone === 'info'
                  ? 'text-info'
                  : 'text-text-muted'
        }`}
      >
        {children}
      </Text>
    </View>
  );
}
