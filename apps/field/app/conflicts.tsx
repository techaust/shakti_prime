import { useRouter } from 'expo-router';
import { openWork } from '../src/jobs/open-work';
import { ConflictsScreen } from '../src/screens/conflicts-screen';

export default function ConflictsRoute() {
  const router = useRouter();
  return (
    <ConflictsScreen
      onToday={() => {
        router.navigate('/');
      }}
      onKept={() => {
        router.navigate({ pathname: '/kept', params: { from: 'conflicts' } });
      }}
      onChecklist={(projectId, stepKey) => {
        openWork(router, projectId, { kind: 'checklist', stepKey });
      }}
      onClaim={(claim) => {
        router.navigate({ pathname: '/expenses', params: { claim } });
      }}
    />
  );
}
