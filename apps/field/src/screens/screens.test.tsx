import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { BackHandler, Keyboard, Linking } from 'react-native';
import type { Api } from '../auth/api';
import type { Biometrics } from '../auth/session';
import { createSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { tokenStore } from '../auth/token-store';
import { t } from '../i18n';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import { CodeAgainScreen } from './code-again-screen';
import { SignInScreen } from './sign-in-screen';
import { UnlockScreen } from './unlock-screen';
import { recordCheckIn } from '../capture/check-in';
import { PHOTO_MISSING } from '../auth/api';
import { createSyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { PERSON, ENTITY, fakeOffice } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { keptOnPhone, UpdateScreen } from './update-screen';

const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;

beforeEach(() => {
  values.clear();
});

function withSession(api: ReturnType<typeof fakeApi>) {
  const session = createSession(api as unknown as Api);
  return {
    session,
    wrap: (ui: React.ReactElement) => <SessionProvider session={session}>{ui}</SessionProvider>,
  };
}

// The first screen rendered pays React Native's cold start; with every workspace's tests running at
// once (integrate.sh, CI) it passed Jest's 5-second default (28-11-2026).
const COLD_START_MS = 20_000;

describe('the sign-in screen', () => {
  it(
    'signs in with the email and password and moves on to choosing a PIN',
    async () => {
      const api = fakeApi();
      const { session, wrap } = withSession(api);
      await render(wrap(<SignInScreen />));
      await fireEvent.changeText(
        screen.getByLabelText(t('signIn.email')),
        ' rakesh.meena@shaktisupreme.in ',
      );
      await fireEvent.changeText(
        screen.getByLabelText(t('signIn.password')),
        'monsoon pump 2026 river',
      );
      await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
      await waitFor(() => {
        expect(session.getState()).toEqual({ status: 'locked', hasPin: false });
      });
      expect(api.signIn).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'rakesh.meena@shaktisupreme.in',
          password: 'monsoon pump 2026 river',
        }),
      );
    },
    COLD_START_MS,
  );

  it('asks for the authenticator code when the role needs one, and shows a refusal in plain words', async () => {
    const api = fakeApi({ signIn: jest.fn(() => no('totp_required')) });
    const { wrap } = withSession(api);
    await render(wrap(<SignInScreen />));
    expect(screen.queryByLabelText(t('signIn.code'))).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
    expect(await screen.findByText(t('errors.totp_required'))).toBeTruthy();
    expect(screen.getByLabelText(t('signIn.code'))).toBeTruthy();

    api.signIn.mockImplementation(() => no('invalid_credentials'));
    await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
    expect(await screen.findByText(t('errors.invalid_credentials'))).toBeTruthy();
  });

  it('says how long a lock lasts, in whole minutes', async () => {
    const locked = {
      ok: false,
      reason: 'account_locked',
      status: 401,
      retryAfterMs: 29 * 60_000 - 1,
    };
    const api = fakeApi({ signIn: jest.fn(() => Promise.resolve(locked)) });
    const { wrap } = withSession(api);
    await render(wrap(<SignInScreen />));
    await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
    expect(
      await screen.findByText('Too many tries. Wait 29 minutes before you try again.'),
    ).toBeTruthy();
  });

  it('says why the phone was signed out', async () => {
    const { wrap } = withSession(fakeApi());
    await render(wrap(<SignInScreen notice="errors.device_revoked" />));
    expect(screen.getByText(t('errors.device_revoked'))).toBeTruthy();
  });
});

const noBiometrics: Biometrics = {
  available: () => Promise.resolve(false),
  confirm: () => Promise.resolve(false),
};

describe('the authenticator code asked again (SR1-M1)', () => {
  /** A phone signed in earlier, restarted and opened with its PIN, whose refresh says the code is due. */
  async function codeDuePhone(api: ReturnType<typeof fakeApi>) {
    await withSession(fakeApi()).session.signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    const { session, wrap } = withSession(api);
    await session.start();
    await session.unlockWithPin('2468');
    expect(session.getState()).toEqual({ status: 'codeDue' });
    return { session, wrap };
  }

  it('asks for the code with the sign-in screen’s field and hint, shows a refusal, and opens on the right one', async () => {
    const api = fakeApi({
      refresh: jest.fn(() => no('second_factor_due')),
      secondFactor: jest.fn(() => no('totp_invalid')),
    });
    const { session, wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    expect(screen.getByText(t('codeAgain.title'))).toBeTruthy();
    expect(screen.getByText(t('codeAgain.intro'))).toBeTruthy();
    expect(screen.getByText(t('signIn.codeHint'))).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '000000');
    await fireEvent.press(screen.getByRole('button', { name: t('codeAgain.submit') }));
    expect(await screen.findByText(t('errors.totp_invalid'))).toBeTruthy();
    expect(session.getState()).toEqual({ status: 'codeDue' });

    api.secondFactor.mockImplementation(() => ok(tokenPair(3)));
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), ' 492039 ');
    await fireEvent.press(screen.getByRole('button', { name: t('codeAgain.submit') }));
    await waitFor(() => {
      expect(session.getState()).toMatchObject({ status: 'ready', offline: false });
    });
    expect(api.secondFactor.mock.calls.at(-1)?.[2]).toBe('492039');
  });

  const dueApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
    fakeApi({ refresh: jest.fn(() => no('second_factor_due')), ...overrides });
  const button = (name: string) => screen.getByRole('button', { name });

  it('keeps Continue off until the box holds six digits', async () => {
    const api = dueApi();
    const { wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    for (const typed of ['', '12345', '12a456']) {
      await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), typed);
      expect(button(t('codeAgain.submit'))).toBeDisabled();
      await fireEvent.press(button(t('codeAgain.submit')));
    }
    expect(api.secondFactor).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '492039');
    expect(button(t('codeAgain.submit'))).toBeEnabled();
  });

  it('says how long the code is locked for, and never names an email or a password', async () => {
    const api = dueApi({
      secondFactor: jest.fn(() =>
        Promise.resolve({
          ok: false,
          reason: 'account_locked',
          status: 401,
          retryAfterMs: 3_540_500,
        }),
      ),
    });
    const { wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '000000');
    await fireEvent.press(button(t('codeAgain.submit')));
    expect(
      await screen.findByText('Too many tries. Wait 60 minutes before you try again.'),
    ).toBeTruthy();

    api.secondFactor.mockImplementation(() => no('validation_failed'));
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '000001');
    await fireEvent.press(button(t('codeAgain.submit')));
    expect(await screen.findByText(t('codeAgain.sixDigits'))).toBeTruthy();
    expect(screen.queryByText(t('errors.validation_failed'))).toBeNull();
  });

  it('lets one button run at a time', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const api = dueApi({
      secondFactor: jest.fn(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      ),
    });
    const { session, wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '000000');
    await fireEvent.press(button(t('codeAgain.submit')));
    expect(button(t('settings.signOut'))).toBeDisabled();
    answer({ ok: false, reason: 'totp_invalid' });
    expect(await screen.findByText(t('errors.totp_invalid'))).toBeTruthy();

    // And while the phone signs out, the code cannot be sent.
    const clear = jest.spyOn(tokenStore, 'clear');
    clear.mockImplementation(() => new Promise(() => undefined));
    await fireEvent.changeText(screen.getByLabelText(t('signIn.code')), '492039');
    await fireEvent.press(button(t('settings.signOut')));
    await fireEvent.press(button(t('settings.signOutYes')));
    expect(button(t('codeAgain.submit'))).toBeDisabled();
    expect(session.getState()).toEqual({ status: 'codeDue' });
    clear.mockRestore();
  });

  it('closes the keyboard and takes Android’s Back, so neither reaches the app beneath', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const exit = jest.spyOn(BackHandler, 'exitApp');
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    const { wrap } = await codeDuePhone(dueApi());
    const view = await render(wrap(<CodeAgainScreen />));
    expect(dismiss).toHaveBeenCalledTimes(1);
    const [event, pressed] = listen.mock.calls.at(-1) as [string, () => boolean];
    expect(event).toBe('hardwareBackPress');
    expect(pressed()).toBe(true);
    expect(exit).toHaveBeenCalledTimes(1);
    await view.unmount();
    for (const spy of [dismiss, exit, listen]) spy.mockRestore();
  });

  it('signs the phone out from the code screen', async () => {
    const api = fakeApi({ refresh: jest.fn(() => no('second_factor_due')) });
    const { session, wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    await fireEvent.press(button(t('settings.signOut')));
    // It asks first, and nothing happens until the person says so.
    expect(screen.getByText(t('codeAgain.askSignOutWhy'))).toBeTruthy();
    // Settings' own promise of a form that is not finished, here without its name.
    expect(screen.getByText(/A form you have not finished is kept here for 30 days/)).toBeTruthy();
    await fireEvent.press(button(t('settings.stay')));
    expect(session.getState()).toEqual({ status: 'codeDue' });
    await fireEvent.press(button(t('settings.signOut')));
    await fireEvent.press(button(t('settings.signOutYes')));
    await waitFor(() => {
      expect(session.getState()).toEqual({ status: 'signedOut' });
    });
    expect(await tokenStore.refreshToken()).toBeNull();
  });
});

describe('a forgotten password', () => {
  it("opens the website's own page in the phone's browser", async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { wrap } = withSession(fakeApi());
    await render(wrap(<SignInScreen />));
    await fireEvent.press(screen.getByRole('button', { name: t('signIn.forgot') }));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https?:\/\/[^/]+\/forgot-password$/));
    open.mockRestore();
  });
});

describe('the unlock screen', () => {
  it('counts a PIN once, however fast its last digit is typed again', async () => {
    const { session, wrap } = withSession(fakeApi());
    await session.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    await render(wrap(<UnlockScreen hasPin biometrics={noBiometrics} />));
    const pin = screen.getByLabelText(t('unlock.pin'));
    await act(async () => {
      const type = pin.props.onChangeText as (value: string) => void;
      type('1111');
      type('1111');
      await Promise.resolve();
    });
    expect(await screen.findByText(t('unlock.wrong', { count: 4 }))).toBeTruthy();
  });

  it('has a new PIN chosen and typed again, and starts over when the two differ', async () => {
    const api = fakeApi();
    const { session, wrap } = withSession(api);
    await session.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await render(wrap(<UnlockScreen hasPin={false} biometrics={noBiometrics} />));
    expect(screen.getByText(t('unlock.chooseTitle'))).toBeTruthy();
    const pin = () => screen.getByLabelText(t('unlock.pin'));
    // The fourth digit goes on by itself; the keyboard's own key before it says what is missing.
    await fireEvent.changeText(pin(), '12');
    expect(screen.getByText(t('unlock.typed', { count: 2 }))).toBeTruthy();
    await fireEvent(pin(), 'submitEditing');
    expect(screen.getByText(t('unlock.pinLength'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2468');
    expect(screen.getByText(t('unlock.confirmTitle'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2469');
    expect(screen.getByText(t('unlock.mismatch'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2468');
    await fireEvent.changeText(pin(), '2468');
    await waitFor(() => {
      expect(session.getState()).toMatchObject({ status: 'ready' });
    });
    expect(await tokenStore.pinMatches('2468')).toBe(true);
    expect([...values.values()]).not.toContain('2468');
  });

  it('opens with the PIN, counts the tries left, and offers the fingerprint when the phone has one', async () => {
    const { session, wrap } = withSession(fakeApi());
    await session.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    const confirm = jest.fn(() => Promise.resolve(true));
    await render(
      wrap(
        <UnlockScreen hasPin biometrics={{ available: () => Promise.resolve(true), confirm }} />,
      ),
    );
    await fireEvent.changeText(screen.getByLabelText(t('unlock.pin')), '1111');
    expect(await screen.findByText(t('unlock.wrong', { count: 4 }))).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: t('unlock.biometric') }));
    await waitFor(() => {
      expect(session.getState()).toMatchObject({ status: 'ready' });
    });
    expect(confirm).toHaveBeenCalledWith(t('unlock.biometricPrompt'));
  });
});

describe('the update gate', () => {
  it('names both versions and opens the Play Store', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(<UpdateScreen minimum="1.2.0" />);
    expect(screen.getByText(t('update.title'))).toBeTruthy();
    expect(
      screen.getByText(t('update.yours', { version: '1.0.0', minimum: '1.2.0' })),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('update.open') }));
    expect(open).toHaveBeenCalledWith('market://details?id=com.shaktiprime.field');
  });

  it('says what is kept on the phone and that it is sent after the update (F5)', async () => {
    const engine = createSyncEngine(memoryDatabase('update-gate'), fakeOffice().transport(), {
      owner: PERSON,
    });
    await recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      photo: {
        uri: 'file:///photos/selfie.jpg',
        contentType: 'image/jpeg',
        size: 120_000,
        sha256: 'f'.repeat(64),
      },
      position: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
      at: '2026-12-04T05:00:00.000Z',
    });
    expect(await keptOnPhone(engine.database)).toEqual({ changes: 1, photos: 1 });
    await render(<UpdateScreen minimum="1.2.0" database={engine.database} />);
    expect(await screen.findByText(t('update.kept', { changes: 1, photos: 1 }))).toBeTruthy();
  });

  it('counts only what is sent after the update: not To check, not a photo gone (F5)', async () => {
    const engine = createSyncEngine(memoryDatabase('update-gate-sent'), fakeOffice().transport(), {
      owner: PERSON,
    });
    for (const [name, at] of [
      ['first', '2026-12-04T05:00:00.000Z'],
      ['second', '2026-12-04T06:00:00.000Z'],
    ] as const) {
      await recordCheckIn(engine, {
        type: 'office_in',
        entityId: ENTITY,
        photo: {
          uri: `file:///photos/${name}.jpg`,
          contentType: 'image/jpeg',
          size: 120_000,
          sha256: 'f'.repeat(64),
        },
        position: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
        at,
      });
    }
    expect(await keptOnPhone(engine.database)).toEqual({ changes: 2, photos: 2 });
    const [change] = await engine.database.get(SYNC_TABLES.outbox).query().fetch();
    const [photo] = await engine.database.get(SYNC_TABLES.photos).query().fetch();
    await engine.database.write(async () => {
      await change?.update((row) => {
        row._setRaw('status', 'conflict');
      });
      await photo?.update((row) => {
        row._setRaw('last_reason', PHOTO_MISSING);
      });
    });
    expect(await keptOnPhone(engine.database)).toEqual({ changes: 1, photos: 1 });
  });

  it('says nothing is kept when nothing waits', async () => {
    const database = memoryDatabase('update-gate-empty');
    expect(await keptOnPhone(database)).toEqual({ changes: 0, photos: 0 });
    await render(<UpdateScreen database={database} />);
    expect(screen.queryByText(/Kept on this phone/)).toBeNull();
  });
});
