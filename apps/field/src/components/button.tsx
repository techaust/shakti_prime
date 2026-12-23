import { createContext, use, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useColors, type ColorName } from '../theme';
import { Icon, type IconName } from './icon';

/** One main button a screen; the others beside it; `quiet` in the text; `danger` in a question. */
export type ButtonLook = 'primary' | 'secondary' | 'quiet' | 'danger';

const INK: Record<ButtonLook, ColorName> = {
  primary: 'accent-fg',
  secondary: 'text',
  quiet: 'accent-text',
  danger: 'surface',
};

/** True in a row of buttons at the foot: each is as high as the highest beside it. */
export const RowContext = createContext(false);

/**
 * A button, 44 px high or more. Pressed before what it needs is there (`missing`), it does nothing
 * but say so above itself; it is never grey without a reason.
 */
export function Button({
  label,
  name,
  icon,
  onPress,
  pending = false,
  disabled = false,
  missing,
  variant = 'primary',
}: {
  label: string;
  /** Its full name for a screen reader, when the word on it is short: "Open the delivery". */
  name?: string;
  icon?: IconName;
  onPress: () => void;
  pending?: boolean;
  /** Off for now, with nothing under way: what it needs is not there yet. */
  disabled?: boolean;
  /** What is still missing, in a sentence; the press says it instead of acting. */
  missing?: string | undefined;
  variant?: ButtonLook;
}) {
  const colors = useColors();
  const inRow = use(RowContext);
  const [asked, setAsked] = useState(false);
  const off = pending || disabled;
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ busy: pending, disabled: off }}
      disabled={off}
      onPress={() => {
        setAsked(missing !== undefined);
        if (missing === undefined) onPress();
      }}
      className={`min-h-control flex-row items-center gap-2 rounded-md py-2 ${
        variant === 'primary'
          ? 'justify-center bg-accent px-3 active:bg-accent-hover'
          : variant === 'secondary'
            ? 'justify-center border border-border-strong bg-surface px-3 active:bg-surface-2'
            : variant === 'danger'
              ? 'justify-center bg-danger px-3 active:opacity-80'
              : 'active:bg-surface-2'
      } ${disabled ? 'opacity-60' : ''} ${inRow ? 'grow' : ''}`}
    >
      {pending ? (
        <ActivityIndicator color={colors[INK[variant]]} />
      ) : icon === undefined ? null : (
        <Icon name={icon} color={INK[variant]} />
      )}
      <Text
        className={`shrink text-body-phone font-medium ${
          variant === 'primary'
            ? 'text-center text-accent-fg'
            : variant === 'secondary'
              ? 'text-center text-text'
              : variant === 'danger'
                ? 'text-center text-surface'
                : 'text-accent-text'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
  if (missing === undefined || !asked) return button;
  return (
    <View className="gap-2">
      <View accessibilityLiveRegion="polite" className="flex-row items-start gap-2">
        <Icon name="needsYou" color="danger" />
        <Text className="flex-1 text-body-phone text-danger">{missing}</Text>
      </View>
      {button}
    </View>
  );
}
