import type { ReactNode } from 'react';
import { Button } from './button';
import { EmptyState } from './empty-state';
import { WentWrongIcon } from './icons';

/**
 * A page or a part of one that could not open (docs/08-design-system.md §6): what happened, what to
 * do, and one button. It is read out when it takes the place of what was loading. `reference` is
 * the sentence with the code to give when asking for help.
 */
export type FailedStateProps = {
  title: ReactNode;
  detail: ReactNode;
  reference?: ReactNode;
} & (
  | { retryLabel: ReactNode; onRetry: () => void; pending?: boolean; action?: undefined }
  /** Where trying again cannot help: a link to another place. */
  | { action: ReactNode; retryLabel?: undefined }
);

export function FailedState({ title, detail, reference, ...way }: FailedStateProps) {
  return (
    <div role="alert">
      <EmptyState
        icon={<WentWrongIcon />}
        title={title}
        message={
          <>
            {detail}
            {reference === undefined ? null : (
              <span className="text-text-subtle text-caption mt-2 block">{reference}</span>
            )}
          </>
        }
        action={
          way.retryLabel === undefined ? (
            way.action
          ) : (
            <Button variant="secondary" pending={way.pending ?? false} onClick={way.onRetry}>
              {way.retryLabel}
            </Button>
          )
        }
      />
    </div>
  );
}
