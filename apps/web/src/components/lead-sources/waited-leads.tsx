'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useSyncExternalStore } from 'react';
import type { SavedLeadSource } from '../../actions/lead-sources';

type Told = { source: SavedLeadSource['source'] } & {
  waiting: NonNullable<SavedLeadSource['waiting']>;
};

/** What the last save here brought in, kept in the browser while the form's own page opens. */
let told: Told | undefined;
const readers = new Set<() => void>();

/** Says on the form's own page what became of the leads that had waited for it. */
export function tellWaited(next: Told): void {
  told = next;
  for (const reader of readers) reader();
}

const subscribe = (reader: () => void) => {
  readers.add(reader);
  return () => {
    readers.delete(reader);
  };
};

/**
 * What became of the leads that had waited for the form just saved, how many came in first. The
 * region is there before its words, so that they are read out as they come; they go with the page.
 */
export function WaitedLeads({ sourceId }: { sourceId: string | undefined }) {
  const t = useTranslations('leadSources.waited');
  const last = useSyncExternalStore(
    subscribe,
    () => told,
    () => undefined,
  );
  useEffect(
    () => () => {
      if (sourceId === undefined) return;
      // Gone with the page, and not where the form is only drawn anew in its place.
      queueMicrotask(() => {
        if (readers.size === 0) told = undefined;
      });
    },
    [sourceId],
  );
  const of = last !== undefined && last.source.id === sourceId ? last : undefined;
  return (
    <div role="status">
      {of === undefined ? null : (
        <div className="border-border bg-surface flex flex-col gap-1 rounded-md border px-4 py-3">
          <p className="font-semibold">
            {t('cameIn', { count: of.waiting.cameIn, name: of.source.name })}
          </p>
          {of.waiting.setAside === 0 ? null : (
            <p>
              {t('setAside', { count: of.waiting.setAside })}{' '}
              {of.waiting.causes.map((cause) => t(`cause.${cause}`)).join(' ')}
            </p>
          )}
          {of.waiting.waiting === 0 ? null : (
            <p>{t('waiting', { count: of.waiting.waiting })}</p>
          )}
        </div>
      )}
    </div>
  );
}
