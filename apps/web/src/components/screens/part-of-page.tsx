'use client';

import { Button, Skeleton } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { lazy, Suspense, useState, type ComponentType } from 'react';

/**
 * A part that stands on the page from the start and whose code comes a moment after the page's own.
 * When it cannot come, a sentence and a way to ask again stand in its place, where `next/dynamic`
 * would take the whole page away. Call it once in a module, never while drawing.
 */
export function partOfPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  return function PartOfPage(props: P) {
    const fetched = (): ComponentType<P> =>
      lazy<ComponentType<P>>(() =>
        load().then(
          (part) => ({ default: part }),
          (): { default: ComponentType<P> } => ({
            default: () => (
              <NotHere
                onAgain={() => {
                  setPart(fetched);
                }}
              />
            ),
          }),
        ),
      );
    const [Part, setPart] = useState<ComponentType<P>>(fetched);
    return (
      <Suspense fallback={<Skeleton className="h-40" />}>
        <Part {...props} />
      </Suspense>
    );
  };
}

function NotHere({ onAgain }: { onAgain: () => void }) {
  const common = useTranslations('common');
  const signal = useTranslations('signal');
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-danger">
        {common('openFailed')}
      </p>
      <Button variant="secondary" onClick={onAgain}>
        {signal('retry')}
      </Button>
    </div>
  );
}
