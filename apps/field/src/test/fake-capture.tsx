import { Pressable, Text } from 'react-native';
import type { Position, TakenPhoto } from '../capture/capture';
import type { Capture, CameraProps } from '../capture/device';

/** A stand-in for the phone's camera, position and clock, for the capture screens' tests. */
export function fakeCapture(
  options: { position?: Position | undefined; fixAt?: Date; now?: Date } = {},
): Capture & {
  taken: number;
} {
  let shots = 0;
  const capture = {
    taken: 0,
    Camera({ onTaken, page }: CameraProps) {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="shutter"
          onPress={() => {
            shots += 1;
            capture.taken = shots;
            const photo: TakenPhoto = {
              uri: `file:///photos/test-${String(shots)}.jpg`,
              contentType: 'image/jpeg',
              size: 90_000,
              sha256: String(shots).padStart(64, 'a'),
            };
            // The person keeps the photo they have just looked at.
            void onTaken(photo).then(() => {
              page.onUse();
            });
          }}
        >
          <Text>shutter</Text>
        </Pressable>
      );
    },
    position: (): ReturnType<Capture['position']> =>
      Promise.resolve(
        options.position === undefined
          ? undefined
          : { position: options.position, at: (options.fixAt ?? capture.now()).getTime() },
      ),
    now: () => options.now ?? new Date('2026-11-28T04:30:00.000Z'),
  };
  return capture;
}
