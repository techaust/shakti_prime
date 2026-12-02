import { useRouter } from 'expo-router';
import { TodayScreen } from '../src/jobs/today-screen';

export default function TodayRoute() {
  const router = useRouter();
  return (
    <TodayScreen
      onOpenJob={(id) => {
        router.push({ pathname: '/job/[id]', params: { id } });
      }}
    />
  );
}
