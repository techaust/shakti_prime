import { useWindowDimensions } from 'react-native';
import { cutAtLastPart } from '../dates';

const asItIs = (text: string): string => text;

/**
 * How the phone's own text size changes a screen (docs/runs/phase7/vs-field.md point 4). From 1.3
 * times a label stands above its value and buttons stand one above the other; from 1.6 times the
 * foot's buttons go with the page, so that they never take the screen from what is read.
 */
export function useTextSize(): {
  stacked: boolean;
  crowded: boolean;
  footInPage: boolean;
  icons: number;
  /** Text that may hold a document's number, cut where it can be when it is wider than the line. */
  lines: (text: string) => string;
} {
  const { fontScale } = useWindowDimensions();
  return {
    stacked: fontScale >= 1.3,
    // Three buttons in a row fit at the usual text only.
    crowded: fontScale > 1.05,
    footInPage: fontScale >= 1.6,
    // An icon grows with its word, less than it: at twice the text it would crowd the word out.
    lines: fontScale >= 1.6 ? cutAtLastPart : asItIs,
    icons: Math.min(Math.max(fontScale, 1), 1.5),
  };
}
