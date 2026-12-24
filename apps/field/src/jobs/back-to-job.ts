import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler } from 'react-native';

/**
 * Back from a job's work opens that job, on the button and on the phone's own Back. The job's
 * screens are tabs with no tab of their own, and the router's Back from a tab opens the first one,
 * Today. The phone's Back is answered only while the screen shows.
 */
export function useBackToJob(projectId: string): () => void {
  const router = useRouter();
  const back = useCallback(() => {
    router.navigate({ pathname: '/job/[id]', params: { id: projectId } });
  }, [router, projectId]);
  useFocusEffect(
    useCallback(() => {
      const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => {
        pressed.remove();
      };
    }, [back]),
  );
  return back;
}
