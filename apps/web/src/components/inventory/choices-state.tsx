'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { FailureWords } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * Where what a form chooses from stands while it is not here: on its way, or why it did not come,
 * with the way to ask again. `missing` is said when the form is sent before it is here.
 */
export function ChoicesState({
  choices: { data, pending, failure, again },
  waiting,
  missing,
}: {
  choices: {
    data: unknown;
    pending: boolean;
    failure: CommandFailure | undefined;
    again: () => void;
  };
  /** What is on its way: "Looking for their products". */
  waiting: string;
  missing?: string | undefined;
}) {
  const common = useTranslations('common');
  if (data !== undefined) return null;
  return (
    <div className="flex flex-col items-start gap-2">
      <div aria-live="polite">
        {failure === undefined || pending ? (
          <p className="text-text-muted">{waiting}</p>
        ) : (
          <FailureWords failure={failure} />
        )}
      </div>
      {missing === undefined ? null : (
        <p role="alert" className="text-danger">
          {missing}
        </p>
      )}
      {failure === undefined ? null : (
        <Button variant="secondary" size="sm" pending={pending} data-ask-again onClick={again}>
          {common('tryAgain')}
        </Button>
      )}
    </div>
  );
}
