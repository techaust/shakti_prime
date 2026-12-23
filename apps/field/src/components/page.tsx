import {
  createContext,
  use,
  useMemo,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { RowContext } from './button';
import { Icon } from './icon';
import { useTextSize } from './text-size';

/** True where the app's bar stands under the page: the bar then keeps clear of the phone's own. */
export const BarBelowContext = createContext(false);

const ABOVE_THE_BAR: readonly Edge[] = ['top', 'left', 'right'];
const ALL: readonly Edge[] = ['top', 'left', 'right', 'bottom'];

/** A part of a page, as its `ref` gives it. */
export type Part = ComponentRef<typeof View>;
type Scroller = ComponentRef<typeof ScrollView>;
/** The refs a page needs to go to one of its parts, and the way to go there. */
export interface PageScroll {
  scroller: RefObject<Scroller | null>;
  inside: RefObject<Part | null>;
  /** Brings a part of the page under its top: the first answer that is missing. */
  goTo: (part: Part | null | undefined) => void;
}

/** A page's own scrolling, for a screen that sends the person to a part of it. */
export function usePageScroll(): PageScroll {
  const scroller = useRef<Scroller | null>(null);
  const inside = useRef<Part | null>(null);
  return useMemo(
    () => ({
      scroller,
      inside,
      goTo(part) {
        if (part == null || inside.current === null) return;
        part.measureLayout(inside.current, (_left, top) => {
          scroller.current?.scrollTo({ y: Math.max(0, top - ABOVE_PART), animated: true });
        });
      },
    }),
    [],
  );
}
/** What stays in sight above the part gone to. */
const ABOVE_PART = 16;

/**
 * The ground of every screen: clear of the phone's own bars, scrolling, with what stands at its
 * foot kept in sight over the keyboard.
 */
function Frame({
  children,
  foot,
  scroll,
}: {
  children: ReactNode;
  foot?: ReactNode;
  scroll?: PageScroll | undefined;
}) {
  const barBelow = use(BarBelowContext);
  return (
    <SafeAreaView edges={barBelow ? ABOVE_THE_BAR : ALL} className="flex-1 bg-surface">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          {...(scroll === undefined ? {} : { ref: scroll.scroller, innerViewRef: scroll.inside })}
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
  scroll,
  children,
}: {
  title: string;
  sub?: string | undefined;
  /** The record's `StateLabel`, beside its title. */
  badge?: ReactNode;
  /** The way back: where it leads, in a word, and the whole of it for a screen reader. */
  back?: { label: string; name?: string; onPress: () => void } | undefined;
  /** The page's `Actions`. */
  actions?: ReactNode;
  /** From `usePageScroll()`, where the page can go to one of its parts. */
  scroll?: PageScroll;
  children: ReactNode;
}) {
  const { footInPage, lines } = useTextSize();
  return (
    <Frame
      scroll={scroll}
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
            accessibilityLabel={back.name ?? back.label}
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
          <Text className="pt-1 text-body-phone text-text-muted">{lines(sub)}</Text>
        )}
      </View>
      {footInPage ? actions : null}
      {children}
    </Frame>
  );
}

/**
 * A page's actions: one main button, at most one other, and More. Side by side at the usual text,
 * each as wide as its words ask and as high as the highest; when the text is large, or a little larger with all three, the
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
      <RowContext value>
        <View className="gap-2">
          {main}
          {other === undefined && more === undefined ? null : (
            <View className="flex-row items-stretch gap-2">
              {other === undefined ? null : <View className="flex-1">{other}</View>}
              {more}
            </View>
          )}
        </View>
      </RowContext>
    );
  }
  return (
    <RowContext value>
      <View className="flex-row items-stretch gap-2">
        {other === undefined ? null : (
          <View className={three ? 'grow' : 'shrink grow'}>{other}</View>
        )}
        {main === undefined ? null : (
          <View className="shrink" style={{ flexGrow: 2 }}>
            {main}
          </View>
        )}
        {more}
      </View>
    </RowContext>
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
