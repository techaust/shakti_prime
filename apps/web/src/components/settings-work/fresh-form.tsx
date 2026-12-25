import type { ReactNode } from 'react';
import { ReadAnew } from './read-anew';
import { SettingLoading } from './setting-loading';

/**
 * Around a form that saves a setting as a whole: opened by the browser's Back it is read again
 * before it can be changed (`ReadAnew`). The server draws this with each reading, so each has a mark
 * of its own.
 */
export function FreshForm({ children }: { children: ReactNode }) {
  return (
    <ReadAnew read={crypto.randomUUID()} loading={<SettingLoading shape="form" />}>
      {children}
    </ReadAnew>
  );
}
