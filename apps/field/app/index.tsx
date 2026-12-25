import { useRouter } from 'expo-router';
import { useSessionState } from '../src/auth/session-context';
import { openWork } from '../src/jobs/open-work';
import { TodayScreen } from '../src/jobs/today-screen';

export default function TodayRoute() {
  const router = useRouter();
  const state = useSessionState();
  return (
    <TodayScreen
      offline={state.status === 'ready' && state.offline}
      onOpenJob={(id) => {
        router.push({ pathname: '/job/[id]', params: { id } });
      }}
      onOpenWork={(id, section) => {
        openWork(router, id, section);
      }}
      onOpenKept={() => {
        router.navigate({ pathname: '/kept', params: { from: 'today' } });
      }}
    />
  );
}
