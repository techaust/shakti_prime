import { useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useColors } from '../theme';
import { Icon } from './icon';

interface FieldProps extends Omit<TextInputProps, 'className'> {
  label: string;
  /** What to type, under the box. */
  hint?: string;
  /** What the number is counted in, in the box after it: "m", "litres an hour". */
  unit?: string;
  /** What stands before what is typed: "₹". */
  before?: string;
  /** What is wrong with this answer and what to do; it takes the hint's place. */
  error?: string | undefined;
  /** A small button in the box, at its end. */
  end?: ReactNode;
}

/**
 * A box with its label above it and its hint, or what is wrong with it, under it. A screen reader
 * hears the label, then what is under the box, together with the box.
 */
export function Field({ label, hint, unit, before, error, end, ...input }: FieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const wrong = error !== undefined;
  const under = error ?? hint;
  return (
    <View className="gap-2">
      <Text className="text-body-phone font-medium text-text">{label}</Text>
      <View
        className={`min-h-control flex-row items-center gap-2 rounded-md bg-surface px-3 ${
          wrong
            ? 'border-2 border-danger'
            : focused
              ? 'border-2 border-accent'
              : 'border border-border-strong'
        }`}
      >
        {before === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{before}</Text>
        )}
        <TextInput
          accessibilityLabel={label}
          {...(under === undefined ? {} : { accessibilityHint: under })}
          cursorColor={colors.accent}
          selectionColor={colors['accent-soft']}
          className="min-h-control flex-1 py-2 text-body-phone text-text"
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
        {unit === undefined ? null : (
          <Text className="shrink text-body-phone text-text-muted">{unit}</Text>
        )}
        {end}
      </View>
      {under === undefined ? null : wrong ? (
        <View accessibilityLiveRegion="polite" className="flex-row items-start gap-2">
          <Icon name="needsYou" color="danger" size={16} />
          <Text className="flex-1 text-body-dense text-danger">{under}</Text>
        </View>
      ) : (
        <Text className="text-body-dense text-text-muted">{under}</Text>
      )}
    </View>
  );
}

/** A password's box, with the word that shows what is typed and hides it again. */
export function PasswordField({
  showLabel,
  showName,
  hideLabel,
  hideName,
  ...field
}: Omit<FieldProps, 'end' | 'secureTextEntry'> & {
  /** The words on the button, and its whole names for a screen reader. */
  showLabel: string;
  showName: string;
  hideLabel: string;
  hideName: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...field}
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      end={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? hideName : showName}
          onPress={() => {
            setShown(!shown);
          }}
          className="min-h-control flex-row items-center gap-1 pl-2"
        >
          <Icon name="look" color="accent-text" />
          <Text className="text-body-phone font-medium text-accent-text">
            {shown ? hideLabel : showLabel}
          </Text>
        </Pressable>
      }
    />
  );
}
