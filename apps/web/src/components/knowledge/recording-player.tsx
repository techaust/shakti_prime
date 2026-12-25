'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playKnowledgeRecording } from '../../actions/knowledge';
import { ErrorFact } from '../screens/failure';
import { settle } from '../screens/settle';

/**
 * How old a player's signed address may be before a page that reads the file again signs it again:
 * under the store's 15 minutes (`PRESIGN_SECONDS`).
 */
const RESIGN_AFTER_MS = 10 * 60 * 1000;
/**
 * A player that fails sooner than this after its address was signed is not signed again: the
 * address was good, so the browser cannot play the file.
 */
const RESIGN_MIN_MS = 5_000;

/**
 * A recording's player. Its address lapses after 15 minutes: it is signed again when the player
 * fails on it, or when the page reads the file and the address is getting old (`readAt` changes),
 * and resumes where it was. A failure is signed again once: a fresh address that fails, or a second
 * failure before the recording loaded, is a file this browser cannot play, which it then says; the
 * page's own button downloads it (K3 re-check N2).
 */
export function RecordingPlayer({
  id,
  title,
  url,
  archived,
  readAt,
  textId,
}: {
  id: string;
  title: string;
  /** The recording's short-lived address; undefined when it cannot be played here. */
  url: string | undefined;
  /** Whether that is because it is archived and kept under a company outside the request. */
  archived: boolean;
  /** How often the page has read the file again. */
  readAt: number;
  /** Where the words said stand, which describe the player. */
  textId: string;
}) {
  const t = useTranslations('knowledge.file');
  const [playUrl, setPlayUrl] = useState(url);
  const [unplayable, setUnplayable] = useState(false);
  const signedAt = useRef(0);
  const signedAgainForFailure = useRef(false);
  const resumeAt = useRef<number | undefined>(undefined);
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    signedAt.current = Date.now();
  }, []);
  const signAgain = useCallback(() => {
    if (Date.now() - signedAt.current < RESIGN_MIN_MS) return;
    signedAt.current = Date.now();
    resumeAt.current = player.current?.currentTime;
    void settle(() => playKnowledgeRecording(id)).then((result) => {
      if (result.ok) setPlayUrl(result.data.url);
    });
  }, [id]);
  useEffect(() => {
    if (readAt > 0 && Date.now() - signedAt.current > RESIGN_AFTER_MS) signAgain();
  }, [readAt, signAgain]);

  if (playUrl === undefined) {
    return (
      <p className="text-text-muted">
        {archived ? <ErrorFact reason="knowledge_file_archived" /> : t('cannotPlay')}
      </p>
    );
  }
  if (unplayable) {
    return (
      <p role="status" className="text-text-muted">
        {t('notPlayable')}
      </p>
    );
  }
  return (
    // A spoken recording has no captions; its words under it are its text alternative
    // (WCAG 1.2.1), named to the player by `aria-describedby`.
    <audio
      ref={player}
      controls
      preload="metadata"
      src={playUrl}
      onError={() => {
        if (signedAgainForFailure.current || Date.now() - signedAt.current < RESIGN_MIN_MS) {
          setUnplayable(true);
          return;
        }
        signedAgainForFailure.current = true;
        signAgain();
      }}
      onLoadedMetadata={(event) => {
        // The address played: a later lapse may be signed again.
        signedAgainForFailure.current = false;
        const at = resumeAt.current;
        resumeAt.current = undefined;
        if (at !== undefined && at > 0) event.currentTarget.currentTime = at;
      }}
      aria-label={t('player', { title })}
      aria-describedby={textId}
      className="w-full"
    />
  );
}
