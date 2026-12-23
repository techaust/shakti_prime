import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { SignatureScreen } from '../../../src/jobs/signature-screen';
import { useWithoutBar } from '../../../src/navigation/tab-bar';

/** F3: the customer's signature at a job's handover, with no bar while the phone is in their hands. */
export default function SignatureRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackToJob(id);
  useWithoutBar();
  return <SignatureScreen projectId={id} onBack={back} shown={useIsFocused()} />;
}
