import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Icon, type IconName } from './icon';

export interface BarItem {
  key: string;
  label: string;
  icon: IconName;
  /** How many wait there, and the same in words for a screen reader. */
  count?: { shown: number; words: string } | undefined;
  selected: boolean;
  onPress: () => void;
}

/** Under this width five words fit side by side at their usual size only. */
const NARROW = 340;

/**
 * The app's five places at the foot of the screen, each its icon and its word, in the theme's own
 * colours. The words grow with the phone's text only as far as five of them fit side by side, less
 * on a narrow phone; a screen reader has them whole.
 */
export function Bar({ items, below }: { items: readonly BarItem[]; below: number }) {
  const grows = useWindowDimensions().width < NARROW ? 1 : 1.25;
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-border bg-surface px-1"
      style={{ paddingBottom: below }}
    >
      {items.map(({ key, label, icon, count, selected, onPress }) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityLabel={count === undefined ? label : `${label}, ${count.words}`}
          accessibilityState={{ selected }}
          onPress={onPress}
          className="min-h-bar flex-1 items-center justify-center gap-1 pb-1"
        >
          {/* The mark over the place the person is in: its colour is never the only sign. */}
          <View
            className={`absolute inset-x-3 top-0 h-1 rounded-b-sm ${selected ? 'bg-accent' : ''}`}
          />
          <View className="pt-2">
            <Icon name={icon} color={selected ? 'accent-text' : 'text-muted'} size={20} />
            {count === undefined ? null : (
              <View className="absolute top-1 left-3 min-w-4 items-center rounded-full bg-danger px-1">
                <Text
                  maxFontSizeMultiplier={1.25}
                  className="text-caption font-semibold text-surface"
                >
                  {count.shown}
                </Text>
              </View>
            )}
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={grows}
            className={`text-caption ${
              selected ? 'font-semibold text-accent-text' : 'font-medium text-text-muted'
            }`}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
