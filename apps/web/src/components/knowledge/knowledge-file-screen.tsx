'use client';

import type { KnowledgeFileDetailDto } from '@shakti/contracts';
import { Button, Field, StatusBadge, Textarea, type StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  correctKnowledgeTranscript,
  openKnowledgeFile,
  playKnowledgeRecording,
  recheckKnowledgeFile,
} from '../../actions/knowledge';
import { useOpenFile } from '../files/use-open-file';
import { settle } from '../screens/settle';
import { formatDate } from '../../screens/format';
import { ErrorFact, FailureMessage } from '../screens/failure';
import { sentNow } from '../screens/this-page';
import { useCommand, useQuery } from '../screens/use-command';

/** How often the file is read again while it is being transcribed and read. */
const REFRESH_MS = 4_000;
/**
 * How old a player's signed address may be before the page signs it again when it reads the file:
 * under the store's 15 minutes (`PRESIGN_SECONDS`).
 */
const RESIGN_AFTER_MS = 10 * 60 * 1000;
/**
 * A player that fails sooner than this after its address was signed is not signed again: the
 * address was good, so the browser cannot play the file.
 */
const RESIGN_MIN_MS = 5_000;

/** The longest transcript a person may save (`KNOWLEDGE_TRANSCRIPT_MAX_CHARS`). */
const TRANSCRIPT_MAX = 100_000;

const STATE_TONE: Readonly<Record<KnowledgeFileDetailDto['state'], StatusTone>> = {
  waiting: 'info',
  indexed: 'success',
  failed: 'danger',
  unavailable: 'warning',
  archived: 'neutral',
};

/** The states in which a recording's transcript may be corrected: never while it is being read. */
const CORRECTABLE: ReadonlySet<KnowledgeFileDetailDto['state']> = new Set([
  'indexed',
  'failed',
  'unavailable',
]);

/**
 * A vault file's page (K3): its company, who can find it, its kind and where it stands, with the
 * reason a file could not be read; for a recording, the player beside its transcript, which a
 * holder of `knowledge.vault.write` corrects and saves, reading the file again from it. The file is
 * read again while it is being transcribed and read.
 */
export function KnowledgeFileScreen({
  initial,
  company,
  entityId,
  canCorrect,
  audioUrl,
  audioArchived = false,
}: {
  initial: KnowledgeFileDetailDto;
  /** The company's name; undefined for a file of every company. */
  company: string | undefined;
  /** The company the request acts for when the transcript is saved. */
  entityId: number;
  canCorrect: boolean;
  /** The recording's short-lived address; undefined when it cannot be played here. */
  audioUrl?: string;
  /** Whether that is because it is archived and kept under a company outside the request. */
  audioArchived?: boolean;
}) {
  const t = useTranslations('knowledge');
  const [file, setFile] = useState(initial);
  const read = useQuery<KnowledgeFileDetailDto>();
  const reload = read.load;
  const waiting = file.state === 'waiting';
  // As the server answers (`openVaultFile()`): an archived file's contents, a recording's player and
  // transcript included, are only for who may add files; an upload its checks refused does not open.
  const readable = file.state !== 'archived' || canCorrect;
  const opens =
    readable && file.sourceType !== 'audio' && file.errorReason !== 'knowledge_file_rejected';

  // The player's address lapses after 15 minutes: it is signed again when the player fails on it,
  // or when the page reads the file and the address is getting old, and resumes where it was. A
  // failure is signed again once: a fresh address that fails, or a second failure before the
  // recording loaded, is a file this browser cannot play, which the page then says, with a
  // download in its place (K3 re-check N2).
  const [playUrl, setPlayUrl] = useState(audioUrl);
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
    void settle(() => playKnowledgeRecording(file.id)).then((result) => {
      if (result.ok) setPlayUrl(result.data.url);
    });
  }, [file.id]);

  const onPlayerError = useCallback(() => {
    if (signedAgainForFailure.current || Date.now() - signedAt.current < RESIGN_MIN_MS) {
      setUnplayable(true);
      return;
    }
    signedAgainForFailure.current = true;
    signAgain();
  }, [signAgain]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      reload(
        () => recheckKnowledgeFile(file.id),
        (fresh) => {
          setFile(fresh);
          if (playUrl !== undefined && Date.now() - signedAt.current > RESIGN_AFTER_MS) {
            signAgain();
          }
        },
      );
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, [waiting, reload, file.id, playUrl, signAgain]);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section
        aria-labelledby="knowledge-file-about"
        className="border-border bg-surface flex flex-col gap-3 rounded-md border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="knowledge-file-about" className="text-h3">
            {t('file.about')}
          </h2>
          <span aria-live="polite">
            <StatusBadge tone={STATE_TONE[file.state]}>{t(`state.${file.state}`)}</StatusBadge>
          </span>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-text-muted">{t('files.for')}</dt>
            <dd>{company ?? t('files.everyCompany')}</dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('files.findBy')}</dt>
            <dd>{t(`sensitivity.${file.sensitivity}`)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('files.kind')}</dt>
            <dd>
              {t(`source.${file.sourceType}`)}
              {file.state === 'indexed' ? `, ${t('files.passages', { count: file.chunks })}` : ''}
            </dd>
          </div>
        </dl>
        {file.errorReason === null ? null : (
          <p className="text-sm">
            <ErrorFact reason={file.errorReason} />
          </p>
        )}
        {opens ? <VaultFileOpener file={file} /> : null}
        <FailureMessage failure={read.failure} />
      </section>
      {file.sourceType === 'audio' && readable ? (
        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section
            aria-labelledby="knowledge-file-recording"
            className="flex min-w-0 flex-col gap-3"
          >
            <h2 id="knowledge-file-recording" className="text-h3">
              {t('file.recording')}
            </h2>
            {playUrl === undefined ? (
              <p className="text-text-muted text-sm">
                {audioArchived ? (
                  <ErrorFact reason="knowledge_file_archived" />
                ) : (
                  t('file.cannotPlay')
                )}
              </p>
            ) : unplayable ? (
              <RecordingDownload id={file.id} />
            ) : (
              // A spoken recording has no captions; its transcript beside it is its text
              // alternative (WCAG 1.2.1), named to the player by `aria-describedby`.
              <audio
                ref={player}
                controls
                preload="metadata"
                src={playUrl}
                onError={onPlayerError}
                onLoadedMetadata={(event) => {
                  // The address played: a later lapse may be signed again.
                  signedAgainForFailure.current = false;
                  const at = resumeAt.current;
                  resumeAt.current = undefined;
                  if (at !== undefined && at > 0) event.currentTarget.currentTime = at;
                }}
                aria-label={t('file.player', { title: file.title })}
                aria-describedby="knowledge-file-transcript"
                className="w-full"
              />
            )}
          </section>
          <TranscriptPanel
            file={file}
            entityId={entityId}
            canCorrect={canCorrect}
            onSaved={setFile}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * A recording's transcript: being made while the file is first read; shown as it is to a reader;
 * corrected and saved by a holder of `knowledge.vault.write` once the file is not being read.
 */
function TranscriptPanel({
  file,
  entityId,
  canCorrect,
  onSaved,
}: {
  file: KnowledgeFileDetailDto;
  entityId: number;
  canCorrect: boolean;
  onSaved: (file: KnowledgeFileDetailDto) => void;
}) {
  const t = useTranslations('knowledge');
  const [text, setText] = useState(file.transcript ?? '');
  const [problem, setProblem] = useState<string | undefined>();
  const [notice, setNotice] = useState('');
  const correct = useCommand(correctKnowledgeTranscript, `transcript-${file.id}`);
  const editable = canCorrect && CORRECTABLE.has(file.state);

  // A transcript that arrives while the page is open (the first reading) fills the box.
  const [shown, setShown] = useState(file.transcript);
  if (file.transcript !== shown) {
    setShown(file.transcript);
    setText(file.transcript ?? '');
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim() === '') {
      setProblem(t('file.transcriptMissing'));
      return;
    }
    setProblem(undefined);
    correct.run({ entityId, knowledgeFileId: file.id, transcript: text }, (updated) => {
      setNotice(t('file.savedNotice'));
      // The transcript as kept, its numbers covered, shown at once.
      onSaved(updated);
    });
  }

  const corrected =
    file.transcriptCorrectedAt === null ? null : (
      <p className="text-text-subtle text-xs">
        {t('file.correctedOn')}{' '}
        <time dateTime={file.transcriptCorrectedAt}>{formatDate(file.transcriptCorrectedAt)}</time>
      </p>
    );

  return (
    <section
      aria-labelledby="knowledge-file-transcript-heading"
      className="flex min-w-0 flex-col gap-3"
    >
      <h2 id="knowledge-file-transcript-heading" className="text-h3">
        {t('file.transcript')}
      </h2>
      <p role="status" className="text-text-muted text-sm">
        {notice}
      </p>
      {editable ? (
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <Field
            id="knowledge-file-transcript"
            label={t('file.transcriptLabel')}
            helper={t('file.transcriptHint')}
            error={problem}
          >
            <Textarea
              value={text}
              rows={14}
              maxLength={TRANSCRIPT_MAX}
              spellCheck={false}
              onChange={(e) => {
                setText(e.target.value);
                setNotice('');
              }}
            />
          </Field>
          {corrected}
          <FailureMessage failure={correct.failure} />
          <Button type="submit" className="self-start" pending={correct.pending}>
            {t('file.save')}
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-2">
          <p id="knowledge-file-transcript" className="break-words whitespace-pre-line">
            {file.transcript ??
              (file.state === 'waiting' ? t('file.transcribing') : t('file.noTranscript'))}
          </p>
          {file.transcript !== null && file.state === 'waiting' ? (
            <p className="text-text-muted text-sm">{t('file.readingAgain')}</p>
          ) : null}
          {corrected}
        </div>
      )}
    </section>
  );
}

/** Opening or saving a vault file is on the trail, so it says whose page asks. */
const openVaultFile = (id: string, download?: boolean) =>
  openKnowledgeFile(id, download, sentNow());

/** A recording this browser cannot play: said, with a download to play it on the device. */
function RecordingDownload({ id }: { id: string }) {
  const t = useTranslations('knowledge');
  const { save, opening, failure } = useOpenFile(openVaultFile);
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-text-muted text-sm" role="status">
        {t('file.notPlayable')}
      </p>
      <Button
        variant="secondary"
        size="sm"
        pending={opening}
        onClick={() => {
          save(id);
        }}
      >
        {t('file.downloadRecording')}
      </Button>
      <FailureMessage failure={failure} />
    </div>
  );
}

/**
 * The file itself: a PDF or a photo opens in a new tab, and a Word document or a workbook, which a
 * browser cannot show, is downloaded.
 */
function VaultFileOpener({ file }: { file: KnowledgeFileDetailDto }) {
  const t = useTranslations('knowledge');
  const { open, save, opening, failure } = useOpenFile(openVaultFile);
  const shown = file.sourceType === 'pdf' || file.sourceType === 'photo';
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        size="sm"
        pending={opening}
        onClick={() => {
          if (shown) open(file.id);
          else save(file.id);
        }}
      >
        {shown ? t('file.open') : t('file.download')}
      </Button>
      <FailureMessage failure={failure} />
    </div>
  );
}
