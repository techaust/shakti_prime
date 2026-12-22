import { useLocalSearchParams, useRouter } from 'expo-router';
import { JobScreen } from '../../src/jobs/job-screen';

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
        if (section.kind === 'checklist') {
          router.push({
            pathname: '/job/checklist/[id]',
            params: { id: id, step: section.stepKey },
          });
          return;
        }
        router.push({ pathname: `/job/${section.kind}/[id]`, params: { id: id } });
      }}
    />
  );
}
