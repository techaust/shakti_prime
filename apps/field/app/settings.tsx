import { useRouter } from 'expo-router';
import { SettingsScreen } from '../src/screens/settings-screen';

export default function SettingsRoute() {
  const router = useRouter();
  return (
    <SettingsScreen
      onOpenKept={() => {
        router.navigate({ pathname: '/kept', params: { from: 'settings' } });
      }}
    />
  );
}
