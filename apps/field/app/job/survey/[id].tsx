import { useLocalSearchParams, useRouter } from 'expo-router';
import { SurveyScreen } from '../../../src/jobs/survey-screen';

/** F3: a job's site survey. */
export default function SurveyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <SurveyScreen
      projectId={String(id)}
      onBack={() => {
        router.back();
      }}
    />
  );
}
