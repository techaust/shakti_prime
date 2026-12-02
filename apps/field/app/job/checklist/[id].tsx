import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChecklistScreen } from '../../../src/jobs/checklist-screen';

/** F3: a step's checklist of a job. */
export default function ChecklistRoute() {
  const { id, step } = useLocalSearchParams<{ id: string; step: string }>();
  const router = useRouter();
  return (
    <ChecklistScreen
      projectId={String(id)}
      stepKey={String(step)}
      onBack={() => {
        router.back();
      }}
    />
  );
}
