import { scale } from '@shakti/tokens';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Door, Field, Logo } from '../components/ui';
import { phoneBiometrics, useSession } from '../auth/session-context';
import { PIN_TRIES, type Biometrics } from '../auth/session';
import { t, type MessageKey } from '../i18n';

const DIGITS = 4;

type Step = 'choose' | 'confirm' | 'enter';

const WORDS = {
  choose: { title: 'unlock.chooseTitle', intro: 'unlock.chooseIntro' },
  confirm: { title: 'unlock.confirmTitle', intro: 'unlock.confirmIntro' },
  enter: { title: 'unlock.enterTitle', intro: 'unlock.enterIntro' },
} as const satisfies Record<Step, { title: MessageKey; intro: MessageKey }>;

/**
 * Opens the app with the 4-digit PIN or the phone's fingerprint (docs/03-roadmap-appendix/phase4.md
 * §2, question 7). Right after a sign-in the person chooses the PIN and types it again. There is no
 * button to go on: the fourth digit does it, and the sentence above the box says so beforehand.
 */
export function UnlockScreen({
  hasPin,
  biometrics = phoneBiometrics,
}: {
  hasPin: boolean;
  biometrics?: Biometrics;
}) {
  const session = useSession();
  const [step, setStep] = useState<Step>(hasPin ? 'enter' : 'choose');
  const [pin, setPin] = useState('');
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<{ key: MessageKey; count?: number } | undefined>(undefined);
  const [canUseBiometric, setCanUseBiometric] = useState(false);
  /** Set while a whole PIN is being looked at, so that one PIN is never counted twice. */
  const checking = useRef(false);

  useEffect(() => {
    if (step !== 'enter') return;
    let live = true;
    void biometrics.available().then((available) => {
      if (live) setCanUseBiometric(available);
    });
    return () => {
      live = false;
    };
  }, [biometrics, step]);

  async function goOn(whole: string) {
    if (step === 'choose') {
      setChosen(whole);
      setPin('');
      setStep('confirm');
      return;
    }
    if (step === 'confirm') {
      if (whole !== chosen) {
        setPin('');
        setChosen('');
        setStep('choose');
        setError({ key: 'unlock.mismatch' });
        return;
      }
      await session.choosePin(whole);
      return;
    }
    const wrong = await session.unlockWithPin(whole);
    setPin('');
    if (wrong !== undefined && wrong.triesLeft > 0) {
      setError({ key: 'unlock.wrong', count: wrong.triesLeft });
    }
  }

  function type(value: string) {
    if (checking.current) return;
    const digits = value.replace(/\D/g, '').slice(0, DIGITS);
    setPin(digits);
    if (digits !== '') setError(undefined);
    if (digits.length < DIGITS) return;
    checking.current = true;
    void goOn(digits).finally(() => {
      checking.current = false;
    });
  }

  return (
    <Door mark={<Logo />} title={t(WORDS[step].title)} intro={t(WORDS[step].intro)}>
      <Field
        // The box starts anew at each step, so its keyboard and its focus do too.
        key={step}
        label={t('unlock.pin')}
        value={pin}
        onChangeText={type}
        hint={t('unlock.typed', { count: pin.length })}
        error={
          error === undefined
            ? undefined
            : t(error.key, error.count === undefined ? {} : { count: error.count })
        }
        keyboardType="number-pad"
        secureTextEntry
        autoFocus
        maxLength={DIGITS}
        onSubmitEditing={() => {
          if (pin.length < DIGITS) setError({ key: 'unlock.pinLength' });
        }}
        submitBehavior="submit"
        style={{ fontSize: scale.font.h1.size, letterSpacing: scale.space[5], textAlign: 'center' }}
      />
      {step === 'enter' && canUseBiometric ? (
        <Button
          variant="secondary"
          icon="fingerprint"
          label={t('unlock.biometric')}
          onPress={() => void session.unlockWithBiometric(biometrics, t('unlock.biometricPrompt'))}
        />
      ) : null}
      {step === 'enter' ? (
        <View className="pt-2">
          <Body muted>{t('unlock.forgotPin', { count: PIN_TRIES })}</Body>
        </View>
      ) : null}
    </Door>
  );
}
