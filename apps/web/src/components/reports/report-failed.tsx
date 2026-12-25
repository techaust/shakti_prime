'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

/**
 * A report that could not be read (docs/runs/phase7/vs-insight.md point 2): what happened and Try
 * again, in the figures' place. The page, its choices and its address stay as they are.
 */
export function ReportFailed({
  title,
  detail,
  reference,
  retry,
}: {
  title: string;
  detail: string;
  reference?: string | undefined;
  retry: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <FailedState
      title={title}
      detail={detail}
      {...(reference === undefined ? {} : { reference })}
      retryLabel={retry}
      pending={pending}
      onRetry={() => {
        start(() => {
          router.refresh();
        });
      }}
    />
  );
}
