'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

/** A part of Home that could not be read, in its own place; "Try again" reads the page anew. */
export function PartFailed({
  title,
  detail,
  reference,
  again,
}: {
  title: string;
  detail: string;
  reference?: string | undefined;
  again: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <FailedState
      title={title}
      detail={detail}
      {...(reference === undefined ? {} : { reference })}
      retryLabel={again}
      pending={pending}
      onRetry={() => {
        start(() => {
          router.refresh();
        });
      }}
    />
  );
}
