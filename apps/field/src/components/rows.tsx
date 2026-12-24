import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { whole } from '../dates';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { useTextSize } from './text-size';

/** Rows under one another, a line between them. */
export function Rows({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View accessibilityLabel={label} className="border-t border-border">
      {children}
    </View>
  );
}

/** A row that opens what it names. */
export function OpenRow({
  icon,
  title,
  number,
  detail,
  state,
  hint,
  onPress,
}: {
  icon?: IconName;
  title: string;
  /** A document's number: drawn in one piece, and read out as it is written. */
  number?: string;
  detail?: string | undefined;
  /** Its `StateLabel`, and the same in words for a screen reader. */
  state?: { label: ReactNode; words: string } | undefined;
  /** What the press does, for a screen reader. */
  hint?: string;
  onPress: () => void;
}) {
  const { lines } = useTextSize();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, number, detail, state?.words]
        .filter((v) => v !== undefined)
        .join(', ')}
      {...(hint === undefined ? {} : { accessibilityHint: hint })}
      onPress={onPress}
      className="min-h-control flex-row items-center gap-3 border-b border-border py-3 active:bg-surface-2"
    >
      {icon === undefined ? null : <Icon name={icon} color="text-muted" />}
      <View className="flex-1 gap-1">
        <Text className="text-body-phone font-medium text-text">{title}</Text>
        {number === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{lines(whole(number))}</Text>
        )}
        {detail === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{detail}</Text>
        )}
        {state?.label}
      </View>
      <Icon name="open" color="text-subtle" size={16} />
    </Pressable>
  );
}

/** A row with one button: what waits for the person, why, and the way to it. */
export function ActionRow({
  icon,
  late = false,
  title,
  detail,
  action,
}: {
  icon: IconName;
  /** Something came back, or should have been done by now; the detail says which. */
  late?: boolean;
  title: string;
  detail: string;
  action: { label: string; name: string; onPress: () => void };
}) {
  const { stacked } = useTextSize();
  return (
    <View className={`gap-3 border-b border-border py-3 ${stacked ? '' : 'flex-row items-center'}`}>
      <View className={`flex-row items-start gap-3 ${stacked ? '' : 'flex-1'}`}>
        <View className={`rounded-lg p-2 ${late ? 'bg-danger-soft' : 'bg-surface-3'}`}>
          <Icon name={icon} color={late ? 'danger' : 'text-muted'} size={16} />
        </View>
        <View className="flex-1">
          <Text className="text-body-phone font-medium text-text">{title}</Text>
          <Text className="text-body-phone text-text-muted">{detail}</Text>
        </View>
      </View>
      <Button
        variant="secondary"
        label={action.label}
        name={action.name}
        onPress={action.onPress}
      />
    </View>
  );
}
