'use client';

import type { StockCountState } from '@shakti/contracts';
import { createContext, use, useState, type ReactNode } from 'react';
import { usePartOnPress } from '../../screens/use-part-on-press';

// Fetched when somebody first cancels a count, with the reading that comes before it.
const loadCancel = () => import('./cancel-count');

/** The count a page is about. */
export interface CountKey {
  entityId: number;
  countId: string;
}

export const CountTasksContext = createContext<{
  count: CountKey;
  /** Told which button asked: it gets the keyboard back. */
  cancel: (button: HTMLElement) => void;
  /** Why the count could not be read before it was cancelled. */
  failure?: ReactNode;
}>({
  count: { entityId: 0, countId: '' },
  cancel: () => undefined,
});

/** Cancelling a whole count, for the buttons anywhere on its pages, which are then read anew. */
export function CountTasks({
  entityId,
  countId,
  state,
  children,
}: CountKey & { state: StockCountState; children: ReactNode }) {
  const { opened, open, close } = usePartOnPress(loadCancel);
  const [failure, setFailure] = useState<ReactNode>();
  return (
    <CountTasksContext
      value={{
        count: { entityId, countId },
        cancel: (button) => {
          setFailure(undefined);
          open(button);
        },
        failure,
      }}
    >
      {children}
      {opened === undefined ? null : (
        <opened.part.CancelCount
          entityId={entityId}
          countId={countId}
          state={state}
          returnFocusTo={() => [opened.button]}
          onFailed={setFailure}
          onClose={close}
        />
      )}
    </CountTasksContext>
  );
}

/** Says why the last thing asked of the count did not happen. */
export function CountFailure() {
  return use(CountTasksContext).failure;
}
