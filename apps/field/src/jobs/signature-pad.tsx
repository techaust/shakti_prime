import { useMemo, useRef } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import { useWithoutBar } from '../navigation/tab-bar';
import { t } from '../i18n';
import type { Point, Stroke } from './png';

/** The pad's height on screen; its width is the screen's. */
export const PAD_HEIGHT = 200;
/** A drawn line's width, in the pad's pixels. */
const LINE = 3;

/**
 * The signature pad, drawn with plain React Native and no package (docs/runs/phase4/
 * f3-field-jobs.md point 7): the touches are kept as strokes of points, and each segment between
 * two points shows as a thin rotated View. The strokes, not the picture, are what Save encodes.
 * The phone is in the customer's hands meanwhile, so the bar is away, and the page under the
 * finger does not scroll off with the line.
 */
export function SignaturePad({
  strokes,
  onChange,
  onSize,
}: {
  strokes: readonly Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onSize: (size: { width: number; height: number }) => void;
}) {
  useWithoutBar();
  const current = useRef<Stroke[]>([...strokes]);
  current.current = [...strokes];
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const { locationX: x, locationY: y } = event.nativeEvent;
          onChange([...current.current, [{ x, y }]]);
        },
        onPanResponderMove: (event) => {
          const { locationX: x, locationY: y } = event.nativeEvent;
          const strokesNow = current.current;
          const last = strokesNow.at(-1) ?? [];
          onChange([...strokesNow.slice(0, -1), [...last, { x, y }]]);
        },
      }),
    [onChange],
  );
  const segments: { a: Point; b: Point; key: string }[] = [];
  strokes.forEach((stroke, s) => {
    stroke.forEach((point, i) => {
      const previous = i === 0 ? point : stroke[i - 1];
      if (previous !== undefined) segments.push({ a: previous, b: point, key: `${s}-${i}` });
    });
  });
  return (
    <View
      accessibilityLabel={t('signature.pad')}
      className="overflow-hidden"
      style={{ height: PAD_HEIGHT }}
      onLayout={(event: LayoutChangeEvent) => {
        onSize({
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        });
      }}
      {...responder.panHandlers}
    >
      <View
        pointerEvents="none"
        className="absolute inset-x-0 border-t border-border-strong"
        style={{ bottom: 40, marginHorizontal: 32 }}
      />
      {segments.map(({ a, b, key }) => {
        const length = Math.max(LINE, Math.hypot(b.x - a.x, b.y - a.y));
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        return (
          <View
            key={key}
            pointerEvents="none"
            className="absolute bg-text"
            style={{
              left: (a.x + b.x) / 2 - length / 2,
              top: (a.y + b.y) / 2 - LINE / 2,
              width: length,
              height: LINE,
              borderRadius: LINE / 2,
              transform: [{ rotate: `${String(angle)}rad` }],
            }}
          />
        );
      })}
    </View>
  );
}
