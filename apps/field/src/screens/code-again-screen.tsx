import { useEffect, useState } from 'react';
import { BackHandler, Keyboard, View } from 'react-native';
import { Body, Button, Door, Field, Logo, Notice, Question } from '../components/ui';
import { useSession } from '../auth/session-context';
import type { RefusalWords } from '../auth/session';
import { t } from '../i18n';

/** The only code this screen takes, as the sign-in screen: six digits, never a backup code. */
const CODE = /^\d{6}$/;

/**
 * SR1-M1: the authenticator code again, every 12 hours for a person with an app, after the PIN or
 * fingerprint. Built as the sign-in screen's code step: the same field, hint and errors. The
 * phone's unsent changes and photos stay as they are; once the code is accepted the app goes on
 * where it was. Signing out here ends the sign-in on this phone as Settings does, and asks first.
 *
 * The app may still be open beneath it, so the screen closes the keyboard of the box that was in
 * use there and takes Android's Back, which leaves the app as it does on the unlock screen, rather
 * than let either reach the screens beneath.
 */
export function CodeAgainScreen() {
  const session = useSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<RefusalWords | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    Keyboard.dismiss();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => {
      back.remove();
    };
  }, []);

  async function submit() {
    setPending(true);
    setError(undefined);
    const outcome = await session.giveCode(code);
    setPending(false);
    if (!outcome.ok) {
      setError(outcome);
      setCode('');
    }
  }

  return (
    <Door mark={<Logo />} title={t('codeAgain.title')} intro={t('codeAgain.intro')}>
      {error === undefined ? null : <Notice>{t(error.error, error.values)}</Notice>}
      <Field
        label={t('signIn.code')}
        hint={t('signIn.codeHint')}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
      />
      <Button
        label={pending ? t('codeAgain.pending') : t('codeAgain.submit')}
        pending={pending}
        disabled={signingOut || !CODE.test(code.trim())}
        onPress={() => void submit()}
      />
      <View className="gap-2 pt-4">
        <Button
          label={signingOut ? t('settings.signingOut') : t('settings.signOut')}
          icon="signOut"
          pending={signingOut}
          disabled={pending}
          variant="secondary"
          onPress={() => {
            setAsking(true);
          }}
        />
        <Body muted>{t('settings.signOutConfirm')}</Body>
      </View>
      <Question
        open={asking}
        title={t('settings.askSignOut')}
        detail={t('codeAgain.askSignOutWhy')}
        confirmLabel={t('settings.signOutYes')}
        keepLabel={t('settings.stay')}
        onConfirm={() => {
          setAsking(false);
          setSigningOut(true);
          void session.signOut();
        }}
        onClose={() => {
          setAsking(false);
        }}
      />
    </Door>
  );
}
