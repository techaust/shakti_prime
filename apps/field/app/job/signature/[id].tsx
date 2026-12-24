import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { SignatureScreen } from '../../../src/jobs/signature-screen';

/** F3: the customer's signature at a job's handover. */
export default function SignatureRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackToJob(id);
  return <SignatureScreen projectId={id} onBack={back} shown={useIsFocused()} />;
}
