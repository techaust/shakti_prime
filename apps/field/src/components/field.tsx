import { useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useColors } from '../theme';
import { Wrong } from './choice';
import { Icon } from './icon';

interface FieldProps extends Omit<TextInputProps, 'className'> {
  label: string;
  /** The number of its place on the picture beside the boxes; the label says it all without it. */
  mark?: number | undefined;
  /** What to type, under the box. */
  hint?: string | undefined;
  /** What the number is counted in, in the box after it: "m", "litres an hour". */
  unit?: string | undefined;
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
export function Field({ label, mark, hint, unit, before, error, end, ...input }: FieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const wrong = error !== undefined;
  const under = error ?? hint;
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        {mark === undefined ? null : <Mark>{mark}</Mark>}
        <Text className="shrink text-body-phone font-medium text-text">{label}</Text>
      </View>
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
        <Wrong>{under}</Wrong>
      ) : (
        <Text className="text-body-dense text-text-muted">{under}</Text>
      )}
    </View>
  );
}

/** A number in a round mark, the same on the picture and at its box. */
export function Mark({ children }: { children: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-5 w-5 items-center justify-center rounded-full bg-accent-soft"
    >
      <Text maxFontSizeMultiplier={1} className="text-caption font-semibold text-accent-text">
        {children}
      </Text>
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
