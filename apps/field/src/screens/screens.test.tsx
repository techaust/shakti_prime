import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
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
import { recordCheckIn } from '../capture/capture';
import { PHOTO_MISSING } from '../auth/api';
import { createSyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice } from '../test/fake-office';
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

  it('signs the phone out from the code screen', async () => {
    const api = fakeApi({ refresh: jest.fn(() => no('second_factor_due')) });
    const { session, wrap } = await codeDuePhone(api);
    await render(wrap(<CodeAgainScreen />));
    await fireEvent.press(screen.getByRole('button', { name: t('settings.signOut') }));
    await waitFor(() => {
      expect(session.getState()).toEqual({ status: 'signedOut' });
    });
    expect(await tokenStore.refreshToken()).toBeNull();
  });
});

describe('the unlock screen', () => {
  it('has a new PIN chosen and typed again, and starts over when the two differ', async () => {
    const api = fakeApi();
    const { session, wrap } = withSession(api);
    await session.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await render(wrap(<UnlockScreen hasPin={false} biometrics={noBiometrics} />));
    expect(screen.getByText(t('unlock.chooseTitle'))).toBeTruthy();
    const pin = () => screen.getByLabelText(t('unlock.pin'));
    const next = () => fireEvent.press(screen.getByRole('button', { name: t('unlock.submit') }));
    await fireEvent.changeText(pin(), '12');
    await next();
    expect(screen.getByText(t('unlock.pinLength'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2468');
    await next();
    expect(screen.getByText(t('unlock.confirmTitle'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2469');
    await next();
    expect(screen.getByText(t('unlock.mismatch'))).toBeTruthy();
    await fireEvent.changeText(pin(), '2468');
    await next();
    await fireEvent.changeText(pin(), '2468');
    await next();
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
    await fireEvent.press(screen.getByRole('button', { name: t('unlock.submit') }));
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
    const engine = createSyncEngine(memoryDatabase('update-gate'), fakeOffice().transport(), {});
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
    const engine = createSyncEngine(
      memoryDatabase('update-gate-sent'),
      fakeOffice().transport(),
      {},
    );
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
