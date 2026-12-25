'use client';

import { createContext, type ComponentProps } from 'react';
import { usePartOnPress } from '../../screens/use-part-on-press';
import { CountTasks } from './count-tasks';
import type { MissingSerial } from './post-count-dialog';

// Fetched when somebody first posts a count.
const loadPost = () => import('./post-count-dialog');

export const PostTaskContext = createContext<{
  /** Told which button asked: it gets the keyboard back. */
  post: (button: HTMLElement) => void;
  /** The form that posts is on its way. */
  posting: boolean;
}>({ post: () => undefined, posting: false });

/** What is done with a whole count on its review: posting it, and cancelling it. */
export function ReviewTasks({
  changes,
  itemsDiffer,
  missing,
  children,
  ...count
}: ComponentProps<typeof CountTasks> & {
  /** How many lines change stock when it is posted, which the post checks. */
  changes: number;
  itemsDiffer: number;
  /** The serial numbers it did not find, each with a reason to give. */
  missing: readonly MissingSerial[];
}) {
  const { pending, opened, open, close } = usePartOnPress(loadPost);
  return (
    <CountTasks {...count}>
      <PostTaskContext value={{ post: open, posting: pending }}>
        {children}
        {opened === undefined ? null : (
          <opened.part.PostCountDialog
            entityId={count.entityId}
            countId={count.countId}
            changes={changes}
            itemsDiffer={itemsDiffer}
            missing={missing}
            returnFocusTo={() => [opened.button]}
            onClose={close}
          />
        )}
      </PostTaskContext>
    </CountTasks>
  );
}
