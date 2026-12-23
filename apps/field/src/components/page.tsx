import { createContext, use, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { Icon } from './icon';
import { useTextSize } from './text-size';

/** True where the app's bar stands under the page: the bar then keeps clear of the phone's own. */
export const BarBelowContext = createContext(false);

const ABOVE_THE_BAR: readonly Edge[] = ['top', 'left', 'right'];
const ALL: readonly Edge[] = ['top', 'left', 'right', 'bottom'];

/**
 * The ground of every screen: clear of the phone's own bars, scrolling, with what stands at its
 * foot kept in sight over the keyboard.
 */
function Frame({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  const barBelow = use(BarBelowContext);
  return (
    <SafeAreaView edges={barBelow ? ABOVE_THE_BAR : ALL} className="flex-1 bg-surface">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-4 pt-4 pb-6"
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {foot}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * A page of the app: the way back above its title, a line under it, and its actions at the foot,
 * under the thumb. With very large text the actions come under the title and scroll with the page,
 * so that they never take the screen from what is read.
 */
export function Page({
  title,
  sub,
  badge,
  back,
  actions,
  children,
}: {
  title: string;
  sub?: string | undefined;
  /** The record's `StateLabel`, beside its title. */
  badge?: ReactNode;
  /** The way back: where it leads, in a word. */
  back?: { label: string; onPress: () => void } | undefined;
  /** The page's `Actions`. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { footInPage } = useTextSize();
  return (
    <Frame
      foot={
        actions === undefined || footInPage ? null : (
          <View className="border-t border-border bg-surface px-4 py-2">{actions}</View>
        )
      }
    >
      <View>
        {back === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={back.label}
            onPress={back.onPress}
            className="min-h-control flex-row items-center gap-1 self-start pr-4"
          >
            <Icon name="back" color="text-muted" size={16} />
            <Text className="shrink text-body-phone text-text-muted">{back.label}</Text>
          </Pressable>
        )}
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text
            accessibilityRole="header"
            // The phone's own large text grows a title less than the words under it, and so does
            // this: at twice the size a long word would be cut.
            maxFontSizeMultiplier={1.6}
            className="shrink text-h1 font-semibold text-text"
          >
            {title}
          </Text>
          {badge}
        </View>
        {sub === undefined ? null : (
          <Text className="pt-1 text-body-phone text-text-muted">{sub}</Text>
        )}
      </View>
      {footInPage ? actions : null}
      {children}
    </Frame>
  );
}

/**
 * A page's actions: one main button, at most one other, and More. Side by side at the usual text,
 * each as wide as its words ask; when the text is large, or a little larger with all three, the
 * main one has the width and the rest stand under it.
 */
export function Actions({
  main,
  other,
  more,
}: {
  main?: ReactNode;
  other?: ReactNode;
  more?: ReactNode;
}) {
  const { stacked, crowded } = useTextSize();
  const three = main !== undefined && other !== undefined && more !== undefined;
  if (stacked || (crowded && three)) {
    return (
      <View className="gap-2">
        {main}
        {other === undefined && more === undefined ? null : (
          <View className="flex-row items-stretch gap-2">
            {other === undefined ? null : <View className="flex-1">{other}</View>}
            {more}
          </View>
        )}
      </View>
    );
  }
  return (
    <View className="flex-row items-stretch gap-2">
      {other === undefined ? null : <View className="shrink grow">{other}</View>}
      {main === undefined ? null : (
        <View className="shrink" style={{ flexGrow: 2 }}>
          {main}
        </View>
      )}
      {more}
    </View>
  );
}

/**
 * The way into the app: the same logo above each step's title and sentence, with the step's boxes
 * and buttons under them. No bar and no foot: there is one thing to do.
 */
export function Door({
  mark,
  title,
  intro,
  children,
}: {
  mark: ReactNode;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <Frame>
      <View className="items-start gap-1 pt-10 pb-2">
        <View className="pb-4">{mark}</View>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.6}
          className="text-h1 font-semibold text-text"
        >
          {title}
        </Text>
        {intro === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{intro}</Text>
        )}
      </View>
      {children}
    </Frame>
  );
}

/** A page with a title alone, for the screens that are not rebuilt yet. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return <Page title={title}>{children}</Page>;
}
