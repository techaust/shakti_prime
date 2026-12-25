'use client';

import { lazy, Suspense, type ComponentProps } from 'react';

const ReadFailed = lazy(() =>
  import('../../screens/read-failed').then((m) => ({ default: m.ReadFailed })),
);

/**
 * A count's sheet that could not be read. The server's page has the words and the button; the file
 * that hears the press follows, so a sheet that is read does not carry it to every counter.
 */
export function SheetNotRead(props: ComponentProps<typeof ReadFailed>) {
  return (
    <Suspense fallback={null}>
      <ReadFailed {...props} />
    </Suspense>
  );
}
