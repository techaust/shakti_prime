'use client';

import type { DiscomPackDto } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { prepareDiscomPack } from '../../actions/discom-packs';
import { formatDateTime } from '../../screens/format';
import { PaperGaps } from '../files/paper-gaps';
import { useOpenFile } from '../files/use-open-file';
import { waitForFile } from '../files/wait-for-file';
import { useCommand } from '../screens/use-command';
import { ActFailure } from './act-failure';
import { useDiscomPacks } from './use-discom-packs';

/** How long a pack may be in preparation before the page says it is taking longer than usual. */
const PREPARING_MS = 90_000;
const isStale = (pack: DiscomPackDto) =>
  Date.now() - new Date(pack.requestedAt).getTime() >= PREPARING_MS;

/**
 * An approval's pack for the electricity company (J10, docs/03-roadmap-appendix/phase4.md §8.3):
 * what it still lacks, the newest one with Open, the ones before it behind a fold, and Prepare for
 * whoever writes the project at the approval's stage. A pack being prepared is waited for (its id
 * is its file's), with a time limit, after which the page says so and offers it again.
 */
export function GatePack({
  project,
  gateId,
  canPrepare,
  version,
}: {
  project: { entityId: number; id: string };
  gateId: string;
  /** Writes the project, at the approval's own stage. */
  canPrepare: boolean;
  /** What the pack is made of, as last saved: what it lacks is asked again when it changes. */
  version: string;
}) {
  const { entityId } = project;
  const read = useDiscomPacks(entityId, project.id, version);
  const packs = read.ofGate(gateId);
  const { add: onPrepared, refresh: onReady } = read;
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
    const stale = isStale(newest);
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

  const [latest, ...earlier] = packs ?? [];
  const openButton = (pack: DiscomPackDto) =>
    pack.state === 'ready' && pack.fileId !== null ? (
      <Button
        size="sm"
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
    );
  const line = (pack: DiscomPackDto) => (
    <div key={pack.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="min-w-0 break-words" data-dynamic>
        {requested(pack)}
      </span>
      {openButton(pack)}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      {canPrepare ? (
        <PaperGaps paper={{ paper: 'discom_pack', entityId, gateId }} version={version} />
      ) : null}
      {packs === undefined ? (
        read.failure === undefined ? (
          <p className="text-text-muted">{t('reading')}</p>
        ) : null
      ) : latest === undefined ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        line(latest)
      )}
      {slow ? <p role="status">{t(canPrepare ? 'slow' : 'slowReader')}</p> : null}
      {canPrepare ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          pending={prepare.pending}
          onClick={prepareNow}
        >
          {t(latest === undefined ? 'preparePack' : 'prepareAgain')}
        </Button>
      ) : null}
      {earlier.length === 0 ? null : (
        <Fold title={t('earlier')} count={earlier.length}>
          <div className="flex flex-col gap-3 pt-3">{earlier.map(line)}</div>
        </Fold>
      )}
      <ActFailure failure={read.failure ?? prepare.failure ?? file.failure} />
    </div>
  );
}
