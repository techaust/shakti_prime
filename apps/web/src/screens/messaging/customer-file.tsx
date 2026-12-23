'use client';

import type { WhatsAppMessageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { openFile } from '../../actions/files';
import { openVoiceNote } from '../../actions/messaging';
import { FailureMessage } from '../../components/screens/failure';
import { useQuery } from '../../components/screens/use-command';
import { playerError } from './player-error';

/** The file's address, when it was given, and, once renewed, where the file goes on from. */
interface Address {
  url: string;
  givenAt: number;
  from: number | undefined;
}

/**
 * A file the customer sent (docs/07-security.md §8). Once its checks passed, a voice note, a sound
 * or a video plays here, and a photo, a sticker or a PDF opens in another tab, each at a 15-minute
 * address asked for on the press; before that, or when the checks refused it, a sentence says so. A
 * voice note is kept as a call recording is, so only a person who may listen to recordings plays
 * one (`canListen`). A phone's older formats (an AMR voice note, a 3GP video) play in few browsers,
 * so one that will not play here is offered to save and play on the device.
 */
export function CustomerFile({
  entityId,
  message,
  canListen,
}: {
  entityId: number;
  message: Pick<WhatsAppMessageDto, 'id' | 'fileId' | 'fileKind' | 'fileState'>;
  canListen: boolean;
}) {
  const t = useTranslations('messaging.thread');
  const { load, pending, failure } = useQuery<{ url: string }>();
  const [address, setAddress] = useState<Address>();
  const [problem, setProblem] = useState<'stopped' | 'unplayable'>();
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const { fileId, fileKind: kind, fileState } = message;
  const plays = kind === 'sound' || kind === 'video';
  const label = kind === null ? t('file') : t(`fileKind.${kind}`);
  const playing = address !== undefined;

  // Play goes as the player comes: the keyboard's place moves to it, not to the top of the page.
  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);

  function open({ download = false, from }: { download?: boolean; from?: number } = {}) {
    if (fileId === null) return;
    load(
      () =>
        kind === 'sound'
          ? openVoiceNote({ entityId, messageId: message.id }, download)
          : openFile(fileId, download),
      ({ url }) => {
        if (plays && !download) {
          setProblem(undefined);
          setAddress({ url, givenAt: Date.now(), from });
        } else window.open(url, '_blank', 'noopener');
      },
    );
  }

  if (fileState === 'checking' || fileState === 'refused' || (kind === 'sound' && !canListen)) {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <span>{label}</span>
        <p className="text-text-muted">
          {t(
            fileState === 'checking'
              ? 'fileChecking'
              : fileState === 'refused'
                ? 'fileRefused'
                : 'voiceNoteLocked',
          )}
        </p>
      </div>
    );
  }

  if (playing) {
    const shared = {
      ref: player,
      controls: true,
      autoPlay: true,
      src: address.url,
      'aria-label': label,
      onLoadedMetadata: (e: SyntheticEvent<HTMLMediaElement>) => {
        if (address.from !== undefined) e.currentTarget.currentTime = address.from;
      },
      onError: (e: SyntheticEvent<HTMLMediaElement>) => {
        const at = e.currentTarget.currentTime;
        const meaning = playerError({
          code: e.currentTarget.error?.code,
          age: Date.now() - address.givenAt,
          at,
          renewedAt: address.from,
        });
        if (meaning === 'renew') open({ from: at });
        else {
          setProblem(meaning);
          setAddress(undefined);
        }
      },
    };
    return (
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <span>{label}</span>
        {kind === 'video' ? (
          <video {...shared} playsInline className="max-h-96 w-full max-w-md rounded-md" />
        ) : (
          <audio {...shared} className="w-full max-w-sm" />
        )}
        <FailureMessage failure={failure} />
      </div>
    );
  }
  const save = problem === 'unplayable';
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>{label}</span>
        <Button
          size="sm"
          variant="link"
          pending={pending}
          onClick={() => {
            open({ download: save });
          }}
        >
          {save ? t('saveFile') : plays ? t('play') : t('open')}
        </Button>
      </div>
      {problem === undefined ? null : (
        <p className="text-text-muted" role="status">
          {t(save ? 'cannotPlay' : 'playStopped')}
        </p>
      )}
      <FailureMessage failure={failure} />
    </div>
  );
}
