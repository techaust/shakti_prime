import { Image, type ImageSourcePropType } from 'react-native';
import back from '../../assets/icons/back.png';
import checkIn from '../../assets/icons/check-in.png';
import checklist from '../../assets/icons/checklist.png';
import claims from '../../assets/icons/claims.png';
import directions from '../../assets/icons/directions.png';
import dispatch from '../../assets/icons/dispatch.png';
import done from '../../assets/icons/done.png';
import fingerprint from '../../assets/icons/fingerprint.png';
import goodToKnow from '../../assets/icons/good-to-know.png';
import look from '../../assets/icons/look.png';
import more from '../../assets/icons/more.png';
import needsYou from '../../assets/icons/needs-you.png';
import noSignal from '../../assets/icons/no-signal.png';
import notYours from '../../assets/icons/not-yours.png';
import open from '../../assets/icons/open.png';
import photo from '../../assets/icons/photo.png';
import settings from '../../assets/icons/settings.png';
import sign from '../../assets/icons/sign.png';
import signOut from '../../assets/icons/sign-out.png';
import survey from '../../assets/icons/survey.png';
import today from '../../assets/icons/today.png';
import waits from '../../assets/icons/waits.png';
import wentWrong from '../../assets/icons/went-wrong.png';
import { useColors, type ColorName } from '../theme';
import { useTextSize } from './text-size';

/**
 * The app's icons, each for one meaning, drawn from the shapes the kit's table names for the same
 * meaning (`packages/ui/src/icons.ts`, Lucide). The app has no package that draws outlines, so each
 * is a small picture with a clear ground at three densities, coloured by its tint. `noSignal` and
 * `fingerprint` are the app's own: the kit has no such icon.
 */
const PICTURES = {
  today,
  checkIn,
  claims,
  needsYou,
  settings,
  directions,
  back,
  open,
  more,
  done,
  waits,
  wentWrong,
  goodToKnow,
  notYours,
  dispatch,
  checklist,
  survey,
  sign,
  photo,
  look,
  signOut,
  noSignal,
  fingerprint,
} as const satisfies Record<string, ImageSourcePropType>;
export type IconName = keyof typeof PICTURES;

/** An icon beside its word, which says the same: a screen reader passes over it. */
export function Icon({
  name,
  color,
  size = 18,
}: {
  name: IconName;
  color: ColorName;
  /** Its width at the phone's normal text; it grows with the words beside it. */
  size?: number;
}) {
  const colors = useColors();
  const { icons } = useTextSize();
  const side = Math.round(size * icons);
  return (
    <Image
      source={PICTURES[name]}
      accessible={false}
      importantForAccessibility="no"
      resizeMode="contain"
      style={{ width: side, height: side, tintColor: colors[color] }}
    />
  );
}
