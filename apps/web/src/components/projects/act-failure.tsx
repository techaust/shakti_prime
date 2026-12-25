'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FailureMessage } from '../screens/failure';
import { answerLost } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why something on the project screens did not happen. An answer that never came says whether the
 * signal is gone, and that what was typed is still here; every other refusal says its own words.
 */
export function ActFailure({
  failure,
  underForm = false,
}: {
  failure: CommandFailure | undefined;
  /** At the end of a form, whose button may be out of its sight: the words are brought into view. */
  underForm?: boolean;
}) {
  const words = useRef<HTMLDivElement>(null);
  const attempt = failure?.attempt;
  useEffect(() => {
    if (underForm && attempt !== undefined) words.current?.scrollIntoView({ block: 'nearest' });
  }, [underForm, attempt]);
  if (failure === undefined) return null;
  return (
    <div ref={words}>
      {answerLost(failure) ? <Lost key={failure.attempt} /> : <FailureMessage failure={failure} />}
    </div>
  );
}

function Lost() {
  const t = useTranslations('projects.lost');
  const [offline] = useState(() => !navigator.onLine);
  return (
    <p role="alert" className="text-danger">
      {t(offline ? 'noSignal' : 'noAnswer')}
    </p>
  );
}
