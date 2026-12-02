import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { useRef, useState, type ComponentType } from 'react';
import { View } from 'react-native';
import { Body, Button, Notice } from '../components/ui';
import { t } from '../i18n';
import type { Position, TakenPhoto } from './capture';

/**
 * What the capture screens need of the phone (F4): its camera, its position and its clock. The
 * screens take it as a prop, so their tests give a stand-in; the app gives `deviceCapture`, on
 * `expo-camera` and `expo-location`. A photo is read once as it is taken, for its size and
 * SHA-256, which the upload declares before any byte is sent; it is never compared with a face.
 */
export interface CameraProps {
  facing: 'front' | 'back';
  onTaken: (photo: TakenPhoto) => void;
  onCancel: () => void;
}

export interface Capture {
  Camera: ComponentType<CameraProps>;
  /** The phone's position now, or undefined when the person has not allowed it or it failed. */
  position: () => Promise<Position | undefined>;
  now: () => Date;
}

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/** The photo at `uri`, read once for its size and SHA-256. */
async function described(uri: string): Promise<TakenPhoto> {
  const bytes = await (await fetch(uri)).arrayBuffer();
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  return { uri, contentType: 'image/jpeg', size: bytes.byteLength, sha256: hex(digest) };
}

function DeviceCamera({ facing, onTaken, onCancel }: CameraProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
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
      <View className="h-80 overflow-hidden rounded-lg">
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
              onTaken(await described(picture.uri));
            } catch {
              setFailed(true);
            } finally {
              setPending(false);
            }
          })();
        }}
      />
      <Button variant="secondary" label={t('capture.cancel')} onPress={onCancel} />
    </View>
  );
}

async function devicePosition(): Promise<Position | undefined> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return undefined;
    const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return {
      lat: fix.coords.latitude,
      lng: fix.coords.longitude,
      accuracyM: Math.round(fix.coords.accuracy ?? 10_000),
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
