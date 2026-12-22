import { useState } from 'react';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { useSession } from '../auth/session-context';
import { t, type MessageKey } from '../i18n';

/**
 * SR1-M1: the authenticator code again, every 12 hours for a person with an app, after the PIN or
 * fingerprint. Built as the sign-in screen's code step: the same field, hint and errors. The
 * phone's unsent changes and photos stay as they are; once the code is accepted the app goes on
 * where it was. Signing out here ends the sign-in on this phone as Settings does.
 */
export function CodeAgainScreen() {
  const session = useSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<MessageKey | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function submit() {
    setPending(true);
    setError(undefined);
    const outcome = await session.giveCode(code);
    setPending(false);
    if (!outcome.ok) {
      setError(outcome.error);
      setCode('');
    }
  }

  return (
    <Screen title={t('codeAgain.title')}>
      <Body muted>{t('codeAgain.intro')}</Body>
      {error === undefined ? null : <Notice>{t(error)}</Notice>}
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
        onPress={() => void submit()}
      />
      <Body muted>{t('settings.signOutConfirm')}</Body>
      <Button
        label={signingOut ? t('settings.signingOut') : t('settings.signOut')}
        pending={signingOut}
        variant="secondary"
        onPress={() => {
          setSigningOut(true);
          void session.signOut();
        }}
      />
    </Screen>
  );
}
