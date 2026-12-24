import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ComponentType } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Actions, Body, Button, Notice } from '../components/ui';
import { useTextSize } from '../components/text-size';
import { t } from '../i18n';
import { useWithoutBar } from '../navigation/tab-bar';
import { DarkGround, useColors } from '../theme';
import { compressPhoto } from '../uploads/compress';
import { KeptPicture } from '../uploads/photo-state';
import type { Position, TakenPhoto } from './capture';
import type { Reading } from './position';

/**
 * What the capture screens need of the phone (F4): its camera, its position and its clock. The
 * screens take it as a prop, so their tests give a stand-in; the app gives `deviceCapture`, on
 * `expo-camera` and `expo-location`. A photo is made smaller as it is taken (F5,
 * `uploads/compress.ts`), and its size and SHA-256 are read from that file, which the upload
 * declares before any byte is sent; it is never compared with a face.
 */
export interface CameraProps {
  facing: 'front' | 'back';
  /**
   * Ends once the photo is kept, answering its id on the phone: the camera waits for it, and says
   * when it could not be. `replaces` is the photo taken a moment ago, when it is taken again.
   */
  onTaken: (photo: TakenPhoto, replaces?: string) => Promise<unknown>;
  onCancel: () => void;
  /**
   * What the camera says when it fills the screen, as it does for the work of a job. Without it, it
   * stands in the page of the screen that opened it (Check in and Claims, until their own slice).
   */
  page?: CameraPage;
}

export interface CameraPage {
  title: string;
  /** Whose work the photo is of. */
  who: string;
  /** What the photo should show. */
  note?: string;
  place: Reading;
  /** The person looked at the photo and keeps it. */
  onUse: () => void;
}

/** A position as the phone read it, and when that reading was made, in milliseconds. */
export interface Fix {
  position: Position;
  at: number;
}

export interface Capture {
  Camera: ComponentType<CameraProps>;
  /** The phone's position, or undefined when the person has not allowed it or it failed. */
  position: () => Promise<Fix | undefined>;
  now: () => Date;
}

/** One picture at a time: taken, made smaller and kept, with what went wrong. */
function useShutter({ onTaken }: Pick<CameraProps, 'onTaken'>) {
  const camera = useRef<CameraView>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The photo just kept, while the person looks at it. */
  const [kept, setKept] = useState<string | undefined>(undefined);
  const [replaces, setReplaces] = useState<string | undefined>(undefined);
  const shoot = () => {
    setPending(true);
    setFailed(false);
    void (async () => {
      try {
        const picture = await camera.current?.takePictureAsync({ quality: 0.6 });
        if (picture === undefined) throw new Error('no picture');
        // F5: made smaller before it is kept; the size and SHA-256 are the smaller file's.
        const photo = await compressPhoto(picture.uri, picture.width, picture.height);
        const id = await onTaken(photo, replaces);
        if (typeof id === 'string') setKept(id);
      } catch {
        setFailed(true);
      } finally {
        setPending(false);
      }
    })();
  };
  const again = () => {
    setReplaces(kept);
    setKept(undefined);
  };
  return { camera, pending, failed, kept, shoot, again };
}

function DeviceCamera(props: CameraProps) {
  useWithoutBar();
  const { page, ...rest } = props;
  return page === undefined ? <CameraInPage {...rest} /> : <FullCamera {...rest} page={page} />;
}

function CameraInPage({ facing, onTaken, onCancel }: Omit<CameraProps, 'page'>) {
  const [permission, requestPermission] = useCameraPermissions();
  const { camera, pending, failed, shoot } = useShutter({ onTaken });
  if (permission?.granted !== true) {
    return (
      <View className="gap-3">
        <Body>{t('capture.cameraAsk')}</Body>
        <Button label={t('capture.allowCamera')} onPress={() => void requestPermission()} />
        <Button variant="secondary" label={t('capture.cancel')} onPress={onCancel} />
      </View>
    );
  }
  return (
    <View className="gap-3">
      {/* As high as it is wide, on any phone: the picture fills its box, which needs a height. */}
      <View className="aspect-square overflow-hidden rounded-lg">
        <CameraView ref={camera} facing={facing} style={{ flex: 1 }} />
      </View>
      {failed ? <Notice>{t('capture.photoFailed')}</Notice> : null}
      <Button label={t('capture.shoot')} pending={pending} onPress={shoot} />
      {/* Off while a photo is being kept: it is there to be removed once it is. */}
      <Button
        variant="secondary"
        label={t('capture.cancel')}
        pending={pending}
        onPress={onCancel}
      />
    </View>
  );
}

/** The shutter's width, as a thumb finds it without looking. */
const SHUTTER = 72;

/** How far the words under the picture grow with the phone's text. */
const NOTE_GROWS = 1.3;

/**
 * The camera over the whole screen, dark in every look: whose work it is for, what it sees, whether
 * the phone knows the place, never its numbers, and one large button. The photo is on the phone
 * from the press on; the person then looks at it, and keeps it or takes it again. The phone's Back
 * closes the camera before the page beneath it, and waits, as Cancel does, while a photo is kept.
 */
function FullCamera({
  facing,
  onTaken,
  onCancel,
  page: { title, who, note, place, onUse },
}: CameraProps & { page: CameraPage }) {
  const [permission, requestPermission] = useCameraPermissions();
  const { camera, pending, failed, kept, shoot, again } = useShutter({ onTaken });
  const { footInPage } = useTextSize();
  const close = kept === undefined ? onCancel : onUse;
  useFocusEffect(
    useCallback(() => {
      const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!pending) close();
        return true;
      });
      return () => {
        pressed.remove();
      };
    }, [close, pending]),
  );
  const allowed = permission?.granted === true;
  return (
    <DarkGround>
      <SafeAreaView className="flex-1">
        <View className="px-4 py-3">
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.6}
            className="text-h2 font-semibold text-text"
          >
            {kept === undefined ? title : t('capture.lookTitle')}
          </Text>
          <Text className="text-body-phone text-text-muted">{who}</Text>
        </View>
        {!allowed ? (
          <View className="flex-1 justify-center gap-3 px-4">
            <Body>
              {t(permission?.canAskAgain === false ? 'capture.cameraOff' : 'capture.cameraAsk')}
            </Body>
            {permission?.canAskAgain === false ? (
              <Button
                label={t('capture.openSettings')}
                onPress={() => void Linking.openSettings()}
              />
            ) : (
              <Button label={t('capture.allowCamera')} onPress={() => void requestPermission()} />
            )}
            <Button variant="secondary" label={t('capture.cancel')} onPress={onCancel} />
          </View>
        ) : kept !== undefined ? (
          <>
            <View className="flex-1">
              <KeptPicture photoId={kept} label={t('capture.taken')} />
            </View>
            <View className="px-4 py-4">
              <Actions
                main={<Button label={t('capture.use')} onPress={onUse} />}
                other={
                  <Button variant="secondary" label={t('capture.takeAgain')} onPress={again} />
                }
              />
            </View>
          </>
        ) : (
          <>
            {/* Whatever the words under it leave: the box has a height, or it shows no picture. */}
            <View className="flex-1">
              <View className="h-full w-full overflow-hidden bg-surface">
                <CameraView ref={camera} facing={facing} style={{ flex: 1 }} />
              </View>
            </View>
            {/* In large text these words grow less, or on a small phone they leave no picture. */}
            <View className="gap-4 px-4 py-4">
              {failed ? <Notice>{t('capture.photoFailed')}</Notice> : null}
              <View>
                {note === undefined ? null : (
                  <Text maxFontSizeMultiplier={NOTE_GROWS} className="text-body-phone text-text">
                    {note}
                  </Text>
                )}
                <Text
                  accessibilityLiveRegion="polite"
                  maxFontSizeMultiplier={NOTE_GROWS}
                  className="text-body-phone text-text-muted"
                >
                  {placeWords(place)}
                </Text>
              </View>
              <View className="flex-row items-center gap-3">
                {/* In large text the word needs more than its half: the button stands beside it. */}
                <View className={footInPage ? '' : 'flex-1 items-start'}>
                  {/* Off while a photo is being kept: it is there to be looked at once it is. */}
                  <Button
                    variant="secondary"
                    label={t('capture.cancel')}
                    disabled={pending}
                    onPress={onCancel}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('capture.shoot')}
                  accessibilityState={{ busy: pending, disabled: pending }}
                  disabled={pending}
                  onPress={shoot}
                  className="min-h-control items-center justify-center rounded-full border-4 border-text p-1 active:opacity-80"
                  style={{ width: SHUTTER, height: SHUTTER }}
                >
                  <View
                    className={`h-full w-full items-center justify-center rounded-full ${pending ? '' : 'bg-text'}`}
                  >
                    {pending ? <Busy /> : null}
                  </View>
                </Pressable>
                <View className="flex-1" />
              </View>
            </View>
          </>
        )}
      </SafeAreaView>
    </DarkGround>
  );
}

function Busy() {
  return <ActivityIndicator color={useColors().text} />;
}

/** Whether the phone knows where the photo is taken, in a sentence and never in numbers. */
export const placeWords = (place: Reading): string =>
  t(
    place === 'pending'
      ? 'capture.placePending'
      : place === undefined
        ? 'capture.placeNotFound'
        : 'capture.placeFound',
  );

/** The longest the phone looks for its place; indoors it may never find one. */
const POSITION_WAIT_MS = 15_000;

async function devicePosition(): Promise<Fix | undefined> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(resolve, POSITION_WAIT_MS);
      }),
    ]).finally(() => {
      clearTimeout(timer);
    });
    if (fix === undefined) return undefined;
    return {
      position: {
        lat: fix.coords.latitude,
        lng: fix.coords.longitude,
        accuracyM: Math.round(fix.coords.accuracy ?? 10_000),
      },
      at: fix.timestamp,
    };
  } catch {
    return undefined;
  }
}

export const deviceCapture: Capture = {
  Camera: DeviceCamera,
  position: devicePosition,
  now: () => new Date(),
};
