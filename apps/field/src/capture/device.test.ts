import * as Location from 'expo-location';
import { deviceCapture } from './device';

// The phone's position for a check-in or a photo: never a wait without end, and never an error.

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
const allowed = Location.requestForegroundPermissionsAsync as unknown as jest.Mock;
const fix = Location.getCurrentPositionAsync as unknown as jest.Mock;

describe('the position on the phone', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('is the fix the phone found, with the time it was made', async () => {
    allowed.mockResolvedValue({ granted: true });
    fix.mockResolvedValue({
      coords: { latitude: 26.45, longitude: 74.64, accuracy: 11.6 },
      timestamp: 1_796_000_000_000,
    });
    expect(await deviceCapture.position()).toEqual({
      position: { lat: 26.45, lng: 74.64, accuracyM: 12 },
      at: 1_796_000_000_000,
    });
  });

  it('is none when location is not allowed', async () => {
    allowed.mockResolvedValue({ granted: false });
    expect(await deviceCapture.position()).toBeUndefined();
  });

  it('is none when the phone finds no fix in 15 seconds, so the work goes on without it', async () => {
    jest.useFakeTimers();
    allowed.mockResolvedValue({ granted: true });
    fix.mockImplementation(() => new Promise(() => undefined));
    const position = deviceCapture.position();
    await jest.advanceTimersByTimeAsync(15_000);
    expect(await position).toBeUndefined();
  });
});
