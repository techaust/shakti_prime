// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';

// A talk that cannot start because the signal has gone, on a page whose box to type in never came:
// the page stays, says why, and keeps the keyboard's place.

vi.mock('../../actions/voice', () => ({
  readVoiceToday: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
  readVoiceCommands: vi.fn(),
}));
vi.mock('next/navigation', () => import('../../testing/navigation'));
// The app's own `dynamic()`: a part that does not come takes the page with it. Outside a build the
// name leads to an older one, which draws nothing instead.
vi.mock('next/dynamic', async () => {
  const { default: app } = await import('next/dist/shared/lib/app-dynamic');
  return { default: 'default' in app ? app.default : app };
});
vi.mock('./typed-question', () => {
  throw new Error('Loading chunk failed');
});

beforeEach(() => {
  vi.stubGlobal('RTCPeerConnection', class {});
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn() },
    configurable: true,
  });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});

it('stays on the page, says why, and the focus stands on what it says', async () => {
  const { VoiceScreen } = await import('./voice-screen');
  await mount(
    <VoiceScreen
      setUp
      canAsk
      minutesLeft={10}
      sessionMaxMinutes={5}
      companies={[]}
      reader={{ playbook: false }}
    />,
  );
  await settled();
  const no = [...document.querySelectorAll<HTMLInputElement>('input[name="record"]')].at(-1);
  if (no === undefined) throw new Error('no recording question');
  await click(no);
  const start = button(en.voice.start.startButton);
  start.focus();
  await click(start);
  await vi.waitFor(async () => {
    await settled();
    expect(document.body.textContent).toContain(en.errors.voice_connection);
  });
  // A part that cannot come takes the page away only once its own load has failed.
  await new Promise((resolve) => setTimeout(resolve, 300));
  await settled();
  expect(document.body.textContent).toContain(en.errors.voice_connection);
  expect(document.activeElement?.getAttribute('role')).toBe('group');
  expect(document.activeElement?.contains(start)).toBe(true);
});
