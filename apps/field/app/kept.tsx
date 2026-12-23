import { useIsFocused, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { usePhoneBack } from '../src/navigation/use-phone-back';
import { KeptScreen } from '../src/screens/kept-screen';

/** What the phone keeps for the office, opened from Today and from Settings. */
export default function KeptRoute() {
  const router = useRouter();
  const shown = useIsFocused();
  const back = useCallback(() => {
    router.navigate('/');
  }, [router]);
  usePhoneBack(shown ? back : undefined);
  return (
    <KeptScreen
      shown={shown}
      onBack={back}
      onToCheck={() => {
        router.navigate('/conflicts');
      }}
    />
  );
}
