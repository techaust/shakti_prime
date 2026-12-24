import { useLocalSearchParams } from 'expo-router';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { ChecklistScreen } from '../../../src/jobs/checklist-screen';

/** F3: a step's checklist of a job. */
export default function ChecklistRoute() {
  const { id, step } = useLocalSearchParams<{ id: string; step: string }>();
  const back = useBackToJob(id);
  return <ChecklistScreen projectId={id} stepKey={step} onBack={back} />;
}
