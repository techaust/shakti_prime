'use client';

import type { WhatsAppFileKind } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { openFile } from '../../actions/files';
import { FailureMessage } from '../../components/screens/failure';
import { useQuery } from '../../components/screens/use-command';

/**
 * A file the customer sent, once its checks passed (docs/07-security.md §8): a voice note, a sound
 * or a video plays here, a photo, a sticker or a PDF opens in another tab, each at a 15-minute
 * address asked for on the press. A phone's older formats (an AMR voice note, a 3GP video) play in
 * few browsers, so one that will not play here is offered to save and play on the device.
 */
export function CustomerFile({ fileId, kind }: { fileId: string; kind: WhatsAppFileKind | null }) {
  const t = useTranslations('messaging.thread');
  const { load, pending, failure } = useQuery<{ url: string }>();
  const [address, setAddress] = useState<string>();
  const [cannotPlay, setCannotPlay] = useState(false);
  const plays = kind === 'sound' || kind === 'video';
  const label = kind === null ? t('file') : t(`fileKind.${kind}`);

  function open(download: boolean) {
    load(
      () => openFile(fileId, download),
      (opened) => {
        if (plays && !download) setAddress(opened.url);
        else window.open(opened.url, '_blank', 'noopener');
      },
    );
  }

  if (address !== undefined && !cannotPlay) {
    const player = {
      controls: true,
      autoPlay: true,
      src: address,
      'aria-label': label,
      onError: () => {
        setCannotPlay(true);
      },
    };
    return (
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <span>{label}</span>
        {kind === 'video' ? (
          <video {...player} playsInline className="max-h-96 w-full max-w-md rounded-md" />
        ) : (
          <audio {...player} className="w-full max-w-sm" />
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>{label}</span>
        <Button
          size="sm"
          variant="link"
          pending={pending}
          onClick={() => {
            open(cannotPlay);
          }}
        >
          {cannotPlay ? t('saveFile') : plays ? t('play') : t('open')}
        </Button>
      </div>
      {cannotPlay ? (
        <p className="text-text-muted" role="status">
          {t('cannotPlay')}
        </p>
      ) : null}
      <FailureMessage failure={failure} />
    </div>
  );
}
