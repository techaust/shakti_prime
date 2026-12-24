import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSessionState } from '../../../src/auth/session-context';
import { useBackToJob } from '../../../src/jobs/back-to-job';
import { SignatureScreen } from '../../../src/jobs/signature-screen';

/** F3: the customer's signature at a job's handover. */
export default function SignatureRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackToJob(id);
  const state = useSessionState();
  return (
    <SignatureScreen
      projectId={id}
      owner={state.status === 'ready' ? (state.person?.email ?? '') : ''}
      onBack={back}
      shown={useIsFocused()}
    />
  );
}
