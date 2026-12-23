import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Body, Button, Door, Field, Logo, Notice, PasswordField } from '../components/ui';
import { forgotPasswordUrl } from '../config';
import { useSession } from '../auth/session-context';
import type { RefusalWords } from '../auth/session';
import { t, type MessageKey } from '../i18n';

/**
 * Sign in with the person's website email and password, and the authenticator code when their role
 * needs one (the server asks for it). A forgotten password is chosen anew on the website, which the
 * phone's browser opens. Once in, the person chooses a PIN on the unlock screen.
 */
export function SignInScreen({ notice }: { notice?: MessageKey | undefined }) {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<RefusalWords | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setError(undefined);
    const outcome = await session.signIn(
      email.trim(),
      password,
      needsCode ? code.trim() : undefined,
    );
    setPending(false);
    if (!outcome.ok) {
      setError(outcome);
      if (outcome.needsCode) setNeedsCode(true);
    }
  }

  return (
    <Door mark={<Logo />} title={t('signIn.title')} intro={t('signIn.intro')}>
      {notice === undefined || error !== undefined ? null : (
        <Notice tone="info">{t(notice)}</Notice>
      )}
      {error === undefined ? null : <Notice>{t(error.error, error.values)}</Notice>}
      <Field
        label={t('signIn.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <PasswordField
        label={t('signIn.password')}
        showLabel={t('signIn.show')}
        showName={t('signIn.showPassword')}
        hideLabel={t('signIn.hide')}
        hideName={t('signIn.hidePassword')}
        value={password}
        onChangeText={setPassword}
        autoComplete="password"
        textContentType="password"
      />
      {needsCode ? (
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
      ) : null}
      <Button
        label={pending ? t('signIn.pending') : t('signIn.submit')}
        pending={pending}
        onPress={() => void submit()}
      />
      <View className="gap-1 pt-2">
        <View className="items-start">
          <Button
            variant="quiet"
            label={t('signIn.forgot')}
            onPress={() => void Linking.openURL(forgotPasswordUrl()).catch(() => undefined)}
          />
        </View>
        <Body muted>{t('signIn.forgotHint')}</Body>
      </View>
    </Door>
  );
}
