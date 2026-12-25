'use client';

import { toast } from '@shakti/ui';
import { useRouter } from 'next/navigation';
import { useSayError } from '../../i18n/use-error-words';

/**
 * Reads the page anew, for a button that says so and after an act that was refused. With no signal
 * the browser would put its own error page in the place of the screen, so the screen stays and
 * says why.
 */
export function useReadAgain(): () => void {
  const router = useRouter();
  const sayError = useSayError();
  return () => {
    if (navigator.onLine) router.refresh();
    else toast.error(sayError('connection_lost'));
  };
}
