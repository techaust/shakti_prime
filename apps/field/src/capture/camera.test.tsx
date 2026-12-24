import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DeviceEventEmitter, Linking } from 'react-native';
import { t } from '../i18n';
import { CoveredContext } from '../components/overlay';
import { BarProvider } from '../navigation/tab-bar';
import type { TakenPhoto } from './capture';
import { deviceCapture, type CameraPage } from './device';

// The camera over the whole screen, as the work of a job opens it: what it says, and what each of
// its buttons and the phone's own Back do.

let mockPermission: { granted: boolean; canAskAgain?: boolean };
const mockAsk = jest.fn();
let mockTake: () => Promise<unknown>;
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockPermission, mockAsk],
  CameraView: function CameraView({ ref }: { ref: { current: unknown } }) {
    ref.current = { takePictureAsync: () => mockTake() };
    return null;
  },
}));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    (jest.requireActual('react') as { useEffect: (run: () => void) => void }).useEffect(effect);
  },
}));
jest.mock('../uploads/compress', () => ({
  compressPhoto: (uri: string) => Promise.resolve({ uri, size: 1, sha256: 'a' }),
}));

const { Camera } = deviceCapture;
const shutter = () => screen.getByRole('button', { name: t('capture.shoot') });
const press = (key: 'cancel' | 'use' | 'takeAgain' | 'allowCamera' | 'openSettings') =>
  fireEvent.press(screen.getByRole('button', { name: t(`capture.${key}`) }));
const phoneBack = () =>
  act(() => {
    DeviceEventEmitter.emit('hardwareBackPress');
  });

/** The camera's page, and what it calls; `refuses`: the phone cannot keep the first photo. */
function opened({ refuses = false } = {}) {
  let shots = 0;
  /** What each photo kept took the place of. */
  const replaced: (string | undefined)[] = [];
  const onTaken = (_photo: TakenPhoto, replaces?: string): Promise<string> => {
    shots += 1;
    if (refuses && shots === 1) return Promise.reject(new Error('the phone is full'));
    replaced.push(replaces);
    return Promise.resolve(`photo-${String(shots)}`);
  };
  const does = {
    onCancel: jest.fn(),
    onUse: jest.fn(),
  };
  const view = (place: CameraPage['place'], covered = false) => (
    <CoveredContext value={covered}>
      <BarProvider>
        <Camera
          facing="back"
          onTaken={onTaken}
          onCancel={does.onCancel}
          page={{
            title: 'Photo of the site',
            who: 'Bhanwar Lal, Kishangarh',
            note: 'Show the whole site.',
            onUse: does.onUse,
            place,
          }}
        />
      </BarProvider>
    </CoveredContext>
  );
  return { does, replaced, view };
}

describe('the camera over the whole screen', () => {
  beforeEach(() => {
    mockPermission = { granted: true };
    mockTake = () => Promise.resolve({ uri: 'file:///camera/1.jpg', width: 4, height: 3 });
    mockAsk.mockClear();
  });

  it('says what the photo is of, for whom, and whether the place is found, never where it is', async () => {
    const { view } = opened();
    const app = await render(view('pending'));
    expect(screen.getByRole('header', { name: 'Photo of the site' })).toBeTruthy();
    expect(screen.getByText('Bhanwar Lal, Kishangarh')).toBeTruthy();
    expect(screen.getByText('Show the whole site.')).toBeTruthy();
    expect(screen.getByText(t('capture.placePending'))).toBeTruthy();
    // On a small phone in very large text these two would leave the picture no room.
    for (const words of ['Show the whole site.', t('capture.placePending')]) {
      expect(screen.getByText(words).props.maxFontSizeMultiplier).toBe(1.3);
    }
    await app.rerender(view({ lat: 26.5012, lng: 74.8503, accuracyM: 9 }));
    expect(screen.getByText(t('capture.placeFound'))).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/26\.5|74\.8/);
    await app.rerender(view(undefined));
    expect(screen.getByText(t('capture.placeNotFound'))).toBeTruthy();
  });

  it('shows the photo to be looked at, and one taken again replaces it', async () => {
    const { does, replaced, view } = opened();
    await render(view(undefined));
    await fireEvent.press(shutter());
    expect(await screen.findByRole('header', { name: t('capture.lookTitle') })).toBeTruthy();
    expect(does.onUse).not.toHaveBeenCalled();
    await press('takeAgain');
    await fireEvent.press(shutter());
    await screen.findByRole('header', { name: t('capture.lookTitle') });
    expect(replaced).toEqual([undefined, 'photo-1']);
    await press('use');
    expect(does.onUse).toHaveBeenCalledTimes(1);
    expect(does.onCancel).not.toHaveBeenCalled();
  });

  it('closes by the phone’s Back as Cancel does, and keeps a photo that was taken', async () => {
    const { does, view } = opened();
    const first = await render(view(undefined));
    await phoneBack();
    expect([does.onCancel, does.onUse].map((f) => f.mock.calls.length)).toEqual([1, 0]);
    await fireEvent.press(shutter());
    await screen.findByRole('header', { name: t('capture.lookTitle') });
    await phoneBack();
    expect([does.onCancel, does.onUse].map((f) => f.mock.calls.length)).toEqual([1, 1]);
    await first.unmount();
  });

  it('leaves the phone’s Back alone while the code page covers it, and answers it again after', async () => {
    const { does, view } = opened();
    const app = await render(view('pending', true));
    // Drawn again beneath the page, as when the place is found.
    await app.rerender(view(undefined, true));
    await phoneBack();
    expect(does.onCancel).not.toHaveBeenCalled();
    await app.rerender(view(undefined));
    await phoneBack();
    expect(does.onCancel).toHaveBeenCalledTimes(1);
  });

  it('says when a photo could not be kept, and takes the next one', async () => {
    const { view } = opened({ refuses: true });
    await render(view(undefined));
    await fireEvent.press(shutter());
    expect(await screen.findByText(t('capture.photoFailed'))).toBeTruthy();
    expect(shutter().props.accessibilityState).toEqual({ busy: false, disabled: false });
    await fireEvent.press(shutter());
    expect(await screen.findByRole('header', { name: t('capture.lookTitle') })).toBeTruthy();
  });

  it('asks for the camera, and once the phone asks no more it leads to its settings', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    mockPermission = { granted: false, canAskAgain: true };
    const { does, view } = opened();
    const app = await render(view(undefined));
    expect(screen.queryByRole('button', { name: t('capture.shoot') })).toBeNull();
    await press('allowCamera');
    expect(mockAsk).toHaveBeenCalledTimes(1);
    mockPermission = { granted: false, canAskAgain: false };
    await app.rerender(view(undefined));
    expect(screen.getByText(t('capture.cameraOff'))).toBeTruthy();
    await press('openSettings');
    expect(open).toHaveBeenCalledTimes(1);
    await press('cancel');
    await waitFor(() => {
      expect(does.onCancel).toHaveBeenCalledTimes(1);
    });
    open.mockRestore();
  });
});
