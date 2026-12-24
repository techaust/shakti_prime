import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { SurveyScreen } from '../../../src/jobs/survey-screen';

/** F3: a job's site survey. */
export default function SurveyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackToJob(id);
  return <SurveyScreen projectId={id} onBack={back} shown={useIsFocused()} />;
}
