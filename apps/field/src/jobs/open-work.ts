import type { useRouter } from 'expo-router';
import type { JobSection } from './job-screen';

/** Opens a section of a job's work, from the job or straight from Today. */
export function openWork(
  router: Pick<ReturnType<typeof useRouter>, 'push'>,
  id: string,
  section: JobSection,
): void {
  if (section.kind === 'checklist') {
    router.push({ pathname: '/job/checklist/[id]', params: { id, step: section.stepKey } });
    return;
  }
  router.push({ pathname: `/job/${section.kind}/[id]`, params: { id } });
}
