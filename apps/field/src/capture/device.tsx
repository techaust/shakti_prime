import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useRef, useState, type ComponentType } from 'react';
import { View } from 'react-native';
import { Body, Button, Notice } from '../components/ui';
import { t } from '../i18n';
import { useWithoutBar } from '../navigation/tab-bar';
import { compressPhoto } from '../uploads/compress';
import type { Position, TakenPhoto } from './capture';

/**
 * What the capture screens need of the phone (F4): its camera, its position and its clock. The
 * screens take it as a prop, so their tests give a stand-in; the app gives `deviceCapture`, on
 * `expo-camera` and `expo-location`. A photo is made smaller as it is taken (F5,
 * `uploads/compress.ts`), and its size and SHA-256 are read from that file, which the upload
 * declares before any byte is sent; it is never compared with a face.
 */
export interface CameraProps {
  facing: 'front' | 'back';
  /** Ends once the photo is kept: the camera waits for it, and says when it could not be. */
  onTaken: (photo: TakenPhoto) => Promise<void>;
  onCancel: () => void;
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

function DeviceCamera({ facing, onTaken, onCancel }: CameraProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  useWithoutBar();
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
      <Button
        label={t('capture.shoot')}
        pending={pending}
        onPress={() => {
          setPending(true);
          setFailed(false);
          void (async () => {
            try {
              const picture = await camera.current?.takePictureAsync({ quality: 0.6 });
              if (picture === undefined) throw new Error('no picture');
              // F5: made smaller before it is kept; the size and SHA-256 are the smaller file's.
              await onTaken(await compressPhoto(picture.uri, picture.width, picture.height));
            } catch {
              setFailed(true);
            } finally {
              setPending(false);
            }
          })();
        }}
      />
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
