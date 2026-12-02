import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialScreen } from '../../../src/jobs/material-screen';

/** F3: the material sent for a job. */
export default function MaterialRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <MaterialScreen
      projectId={String(id)}
      onBack={() => {
        router.back();
      }}
    />
  );
}
