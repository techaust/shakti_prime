import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Mark } from '../components/ui';
import { t } from '../i18n';

/** The picture's lines, in its own pixels from the top: the outlet, the ground and the two waters. */
const HEIGHT = 168;
const OUTLET = 24;
const GROUND = 64;
const AT_REST = 100;
const PUMPING = 132;
const WELL = 28;
/** The well stands a little right of the middle: the words on its left are the longer ones. */
const MIDDLE = '52%';
/** From the well to the outlet's line: past the pipe's end, and its word fits at 320 px. */
const OUTLET_WORDS = 60;

/**
 * A borewell cut open, with the three depths the boxes under it ask for, each by the number of its
 * box. A picture only: the boxes say everything without it, so a screen reader passes over it.
 */
export function WellPicture() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="overflow-hidden rounded-xl border border-border bg-surface"
      style={{ height: HEIGHT }}
    >
      <View
        className="absolute inset-x-0 bottom-0 border-t-2 border-border-strong bg-surface-2"
        style={{ top: GROUND }}
      />
      <View className="absolute left-3" style={{ top: GROUND - 20 }}>
        <Words>{t('survey.pictureGround')}</Words>
      </View>
      {/* The well, its water at rest, and how far the water falls while the pump runs. */}
      <View
        className="absolute bottom-0 border-x-2 border-border-strong bg-surface"
        style={{ top: GROUND - 8, left: MIDDLE, width: WELL, marginLeft: -WELL / 2 }}
      >
        <View
          className="absolute inset-x-0 bottom-0 border-t-2 border-info bg-info-soft"
          style={{ top: AT_REST - GROUND + 8 }}
        />
        <View
          className="absolute inset-x-0 border-t-2 border-dashed border-info"
          style={{ top: PUMPING - GROUND + 8 }}
        />
      </View>
      {/* The pipe from the pump up to the outlet. */}
      <View
        className="absolute border-l-2 border-t-2 border-r-2 border-text"
        style={{ top: OUTLET, left: MIDDLE, width: 56, height: 10, marginLeft: -1 }}
      />
      <View
        className="absolute bg-text"
        style={{ top: OUTLET, bottom: 16, left: MIDDLE, width: 2, marginLeft: -1 }}
      />
      <View
        className="absolute rounded-sm bg-text"
        style={{ bottom: 6, left: MIDDLE, width: 12, height: 20, marginLeft: -6 }}
      />
      <Depth from={GROUND} to={AT_REST} side="left">
        <Words>{t('survey.pictureRest')}</Words>
        <Mark>{1}</Mark>
      </Depth>
      <Depth from={AT_REST} to={PUMPING} side="left">
        <Words>{t('survey.picturePumping')}</Words>
        <Mark>{2}</Mark>
      </Depth>
      <Depth from={OUTLET} to={GROUND} side="right">
        <Mark>{3}</Mark>
        <Words>{t('survey.pictureOutlet')}</Words>
      </Depth>
    </View>
  );
}

/** One depth: a line as long as it, and its name and number beside the line. */
function Depth({
  from,
  to,
  side,
  children,
}: {
  from: number;
  to: number;
  side: 'left' | 'right';
  children: ReactNode;
}) {
  return (
    <View
      className="absolute flex-row items-center gap-1"
      style={{
        top: from + 1,
        height: to - from - 2,
        ...(side === 'left'
          ? { right: '48%', marginRight: WELL / 2 + 6 }
          : { left: MIDDLE, marginLeft: OUTLET_WORDS }),
      }}
    >
      {side === 'left' ? children : null}
      <View className="h-full w-2 items-center border-y-2 border-accent">
        <View className="h-full bg-accent" style={{ width: 2 }} />
      </View>
      {side === 'right' ? children : null}
    </View>
  );
}

function Words({ children }: { children: string }) {
  return (
    <Text maxFontSizeMultiplier={1} className="text-caption text-text">
      {children}
    </Text>
  );
}
