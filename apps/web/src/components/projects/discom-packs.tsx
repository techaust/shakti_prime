'use client';

import type { DiscomPackDto } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { prepareDiscomPack } from '../../actions/discom-packs';
import { formatDateTime } from '../../screens/format';
import { waitForFile } from '../files/wait-for-file';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** How long a pack may be in preparation before the card says it is taking longer than usual. */
const PREPARING_MS = 90_000;

/**
 * A gate's packs for the electricity company on the Subsidy tab (J10, docs/03-roadmap-appendix/
 * phase4.md §8.3), newest first: when and why each was asked for and by whom, and either Being
 * prepared or Open the pack. Whoever writes the project prepares one at the gate's stage. A pack
 * being prepared is waited for as the labels dialog waits for its sheet (the pack's id is its
 * file's id), with a time limit; after it the card says the pack is taking longer than usual and
 * offers Prepare again. Loaded on demand from J4's gate card, so the project page's script stays
 * within its budget. The tab reads the project's packs once for every card (`useDiscomPacks()`):
 * `packs` are this gate's, `onPrepared` shows a pack just prepared, and `onReady` reads again once
 * a pack being prepared is ready.
 */
export function DiscomPacks({
  entityId,
  gateId,
  packs,
  canPrepare,
  onPrepared,
  onReady,
}: {
  entityId: number;
  gateId: string;
  /** The gate's packs, newest first; undefined until the tab's read answers. */
  packs: readonly DiscomPackDto[] | undefined;
  canPrepare: boolean;
  onPrepared: (pack: DiscomPackDto) => void;
  onReady: () => void;
}) {
  const t = useTranslations('discomPacks');
  // The pack the card says is taking longer than usual, if any.
  const [slowId, setSlowId] = useState<string | undefined>();
  const prepare = useCommand(prepareDiscomPack);
  const file = useOpenFile();
  const mounted = useRef(true);
  const waiting = useRef<string | undefined>(undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The newest pack being prepared is waited for, once, until its file is ready or the limit.
  const newest = packs?.[0];
  useEffect(() => {
    if (newest?.state !== 'preparing' || waiting.current === newest.id) return;
    const packId = newest.id;
    waiting.current = packId;
    // A pack asked for before the limit is not waited for again.
    const stale = Date.now() - new Date(newest.requestedAt).getTime() >= PREPARING_MS;
    void (async () => {
      const outcome = stale ? 'slow' : await waitForFile(packId, () => mounted.current);
      if (!mounted.current) return;
      if (outcome === 'ready') onReady();
      else setSlowId(packId);
    })();
  }, [newest, onReady]);
  const slow = slowId !== undefined && slowId === newest?.id;

  function prepareNow() {
    prepare.run({ entityId, gateId }, (pack) => {
      toast.success(t('prepared'));
      onPrepared(pack);
    });
  }

  const requested = (pack: DiscomPackDto) =>
    t.rich('requested', {
      reason: pack.reason,
      name: pack.requestedBy,
      date: formatDateTime(pack.requestedAt),
      time: (chunks) => <time dateTime={pack.requestedAt}>{chunks}</time>,
    });

  return (
    <section aria-label={t('title')} className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">{t('title')}</h4>
      {packs === undefined ? null : packs.length === 0 ? (
        <p className="text-text-muted text-sm">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {packs.map((pack) => (
            <li
              key={pack.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
            >
              <span className="text-sm">{requested(pack)}</span>
              {pack.state === 'ready' && pack.fileId !== null ? (
                <Button
                  variant="secondary"
                  pending={file.opening}
                  onClick={() => {
                    if (pack.fileId !== null) file.open(pack.fileId);
                  }}
                >
                  {t('openPack')}
                </Button>
              ) : (
                <StatusBadge tone="neutral">{t('preparing')}</StatusBadge>
              )}
            </li>
          ))}
        </ul>
      )}
      {slow ? (
        <p role="status" className="text-sm">
          {t('slow')}
        </p>
      ) : null}
      {canPrepare ? (
        <div>
          <Button variant="secondary" pending={prepare.pending} onClick={prepareNow}>
            {slow ? t('prepareAgain') : t('preparePack')}
          </Button>
        </div>
      ) : null}
      <FailureMessage failure={prepare.failure ?? file.failure} />
    </section>
  );
}
