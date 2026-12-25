'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorWords } from '../i18n/use-error-words';

/**
 * A catalogue error under `errors.*`, or nothing. An unexpected failure also shows the reference
 * the person reads to support (docs/08-design-system.md §11). `attempt` remounts the alert, so a screen reader
 * announces the same sentence again after another failed try (AUDIT M50). `sentence` is the
 * failure's own, when the server's page brought it.
 */
export function FormError({
  errorKey,
  attempt = 0,
  ...alert
}: {
  errorKey: string | undefined;
  sentence?: string | undefined;
  reference?: string | undefined;
  id: string;
  attempt?: number;
}) {
  if (errorKey === undefined) return null;
  return <ErrorAlert key={`${String(attempt)} ${errorKey}`} errorKey={errorKey} {...alert} />;
}

/**
 * One failure said once: nothing until its sentence is here, then the alert, which keeps the words
 * it was first read out with even when the file of sentences comes later.
 */
function ErrorAlert({
  errorKey,
  sentence,
  reference,
  id,
}: {
  errorKey: string;
  sentence?: string | undefined;
  reference?: string | undefined;
  id: string;
}) {
  const app = useTranslations('app');
  const words = useErrorWords(sentence === undefined ? errorKey : undefined);
  const now = sentence ?? words(errorKey, { reference });
  const [said, setSaid] = useState(now);
  if (said === undefined && now !== undefined) setSaid(now);
  if (said === undefined) return null;
  return (
    <p id={id} role="alert" className="text-danger text-body">
      {said}
      {reference === undefined ? null : (
        <span className="block">{app('reference', { reference })}</span>
      )}
    </p>
  );
}
