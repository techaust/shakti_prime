'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FailureMessage } from '../screens/failure';
import { answerLost } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why something on the project screens did not happen. An answer that never came says whether the
 * signal is gone, and that what was typed is still here; every other refusal says its own words.
 */
export function ActFailure({ failure }: { failure: CommandFailure | undefined }) {
  if (failure !== undefined && answerLost(failure)) {
    return <Lost key={failure.attempt} />;
  }
  return <FailureMessage failure={failure} />;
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
