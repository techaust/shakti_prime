import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSessionState } from '../../../src/auth/session-context';
import { SignatureScreen } from '../../../src/jobs/signature-screen';

/** F3: the customer's signature at a job's handover. */
export default function SignatureRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const state = useSessionState();
  return (
    <SignatureScreen
      projectId={String(id)}
      owner={state.status === 'ready' ? (state.person?.email ?? '') : ''}
      onBack={() => {
        router.back();
      }}
    />
  );
}
