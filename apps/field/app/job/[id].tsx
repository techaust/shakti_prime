import { useLocalSearchParams, useRouter } from 'expo-router';
import { JobScreen } from '../../src/jobs/job-screen';
import { openWork } from '../../src/jobs/open-work';

/** F3: one job, opened from Today. */
export default function JobRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <JobScreen
      projectId={id}
      onBack={() => {
        router.back();
      }}
      onOpen={(section) => {
        openWork(router, id, section);
      }}
    />
  );
}
