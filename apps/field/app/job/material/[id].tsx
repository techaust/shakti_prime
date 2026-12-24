import { useLocalSearchParams } from 'expo-router';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { MaterialScreen } from '../../../src/jobs/material-screen';

/** F3: the material sent for a job. */
export default function MaterialRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackToJob(id);
  return <MaterialScreen projectId={id} onBack={back} />;
}
