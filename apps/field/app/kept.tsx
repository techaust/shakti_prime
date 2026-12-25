import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { keptFrom } from '../src/navigation/tab-bar';
import { usePhoneBack } from '../src/navigation/use-phone-back';
import { KeptScreen } from '../src/screens/kept-screen';

/** What the phone keeps for the office, opened from Today, Settings and To check. */
export default function KeptRoute() {
  const router = useRouter();
  const shown = useIsFocused();
  const from = keptFrom(useLocalSearchParams());
  const back = () => {
    router.navigate(from === undefined ? '/' : `/${from}`);
  };
  usePhoneBack(shown ? back : undefined);
  return (
    <KeptScreen
      from={from}
      shown={shown}
      onBack={back}
      onToCheck={() => {
        router.navigate('/conflicts');
      }}
    />
  );
}
