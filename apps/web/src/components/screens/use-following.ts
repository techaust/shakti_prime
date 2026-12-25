'use client';

import { useCallback, useState } from 'react';

/**
 * A record that the server's page brought and that an answer may bring forward: `set` shows what a
 * command answered, until the page is read again, whose record then stands. So a page read again
 * (`router.refresh()`) never goes on showing what it was opened with. `ahead` is true between the
 * two, while what stands beside the record is still of the one before.
 */
export function useFollowing<T>(read: T): [value: T, set: (value: T) => void, ahead: boolean] {
  const [held, setHeld] = useState<{ read: T; value: T }>();
  const set = useCallback(
    (value: T) => {
      setHeld({ read, value });
    },
    [read],
  );
  const ahead = held !== undefined && held.read === read;
  return [ahead ? held.value : read, set, ahead];
}
