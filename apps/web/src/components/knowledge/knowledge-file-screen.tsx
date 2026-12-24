'use client';

import type {
  KnowledgeFileDto,
  KnowledgeFileFactsDto,
  KnowledgeFileTextDto,
  RulesFromFileDto,
} from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { ChangeIcon, CloseIcon, DownloadIcon, LookIcon, TryAgainIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  archiveKnowledgeFile,
  openKnowledgeFile,
  recheckKnowledgeFile,
  recheckKnowledgeFileText,
  reindexKnowledgeFile,
} from '../../actions/knowledge';
import { formatDate } from '../../screens/format';
import { filesHref, ruleHref } from '../../screens/knowledge';
import { useOpenFile } from '../files/use-open-file';
import { ErrorFact, FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { CORRECT_FORM } from './correct-words';
import { FileText } from './file-text';
import { RecordingPlayer } from './recording-player';

// Only who may change the vault corrects a recording, and seldom.
const CorrectWords = dynamic(() => import('./correct-words').then((m) => m.CorrectWords));

/** How often the file is read again while it is being transcribed and read. */
const REFRESH_MS = 4_000;

/** The states in which a recording's words may be corrected: never while it is being read. */
const CORRECTABLE: ReadonlySet<KnowledgeFileDto['state']> = new Set([
  'indexed',
  'failed',
  'unavailable',
]);

const WORDS_ID = 'knowledge-file-said';

/** What an Executive or a General Manager may do with the file (`knowledge.vault.write`). */
export interface FileKeeper {
  /** The company the request acts for: the file's own, or any one viewed for a group's file. */
  entityId: number;
  /** How long a file may wait before it can be read again by hand. */
  waitingStaleSeconds: number;
}

/**
 * A vault file's page (K3): its text, in order and open at the place that was found, beside what
 * is known about it and the rules that came from it; for a recording, its player and its words.
 * Reading it again, correcting its words and archiving it are under More, for whoever may change
 * the vault. The file is read again while it is being transcribed and read.
 */
export function KnowledgeFileScreen({
  initial,
  text: initialText,
  company,
  keeper,
  rules,
  part,
  find = '',
  audio,
}: {
  initial: KnowledgeFileFactsDto;
  text: KnowledgeFileTextDto;
  /** The company's name; undefined for a file of every company. */
  company: string | undefined;
  keeper?: FileKeeper | undefined;
  /** The rules made from it, for a person who may write rules. */
  rules?: RulesFromFileDto | undefined;
  /** The part the address opens, counted from 1. */
  part?: number | undefined;
  /** The words the file was found by. */
  find?: string;
  /** A recording's short-lived address, or why there is none. */
  audio?: { url?: string; archived?: boolean };
}) {
  const t = useTranslations('knowledge');
  const router = useRouter();
  const [file, setFile] = useState(initial);
  const [text, setText] = useState(initialText);
  const [readAt, setReadAt] = useState(0);
  const [now, setNow] = useState(0);
  const [correcting, setCorrecting] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const guard = useLeaveGuard(touched);
  const said = useRef<HTMLDivElement>(null);
  const opener = useOpenFile(openKnowledgeFile);
  const again = useCommand(reindexKnowledgeFile);
  const archive = useCommand(archiveKnowledgeFile);
  const { load: reload } = useQuery<KnowledgeFileFactsDto>();
  const { load: reloadText } = useQuery<KnowledgeFileTextDto>();

  const recording = file.sourceType === 'audio';
  const waiting = file.state === 'waiting';
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      setReadAt((n) => n + 1);
      reload(
        () => recheckKnowledgeFile(initial.id),
        (fresh) => {
          setFile(fresh);
          // Read at last: its text is there now.
          if (fresh.state === 'indexed') {
            reloadText(() => recheckKnowledgeFileText({ knowledgeFileId: fresh.id }), setText);
          }
        },
      );
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, reload, reloadText, initial.id]);

  // As the server answers (`openVaultFile()`): an archived file opens only for who may change the
  // vault, and an upload its checks refused does not open.
  const readable = file.state !== 'archived' || keeper !== undefined;
  const opens = readable && file.errorReason !== 'knowledge_file_rejected';
  const shown = file.sourceType === 'pdf' || file.sourceType === 'photo';
  const beingRead =
    waiting && now - Date.parse(file.updatedAt) < (keeper?.waitingStaleSeconds ?? 0) * 1000;

  const stopCorrecting = () => {
    setCorrecting(false);
    setTouched(false);
    setSaving(false);
    // The box has gone with the keyboard's place in it.
    requestAnimationFrame(() => said.current?.focus());
  };

  const more: MoreItem[] =
    keeper === undefined || file.state === 'archived'
      ? []
      : [
          ...(recording
            ? [
                {
                  id: 'correct',
                  label: t('file.correct'),
                  icon: <ChangeIcon aria-hidden />,
                  ...(CORRECTABLE.has(file.state)
                    ? {}
                    : { unavailableBecause: t('file.correctWait') }),
                  onSelect: () => {
                    setCorrecting(true);
                  },
                },
              ]
            : []),
          {
            id: 'read-again',
            label: t('file.readAgain'),
            icon: <TryAgainIcon aria-hidden />,
            ...(beingRead ? { unavailableBecause: t('file.readAgainWait') } : {}),
            onSelect: () => {
              again.run(
                { entityId: keeper.entityId, knowledgeFileId: file.id },
                (updated: KnowledgeFileDto) => {
                  setFile((was) => ({ ...was, ...updated }));
                  toast(t('file.readAgainNotice'));
                },
              );
            },
          },
          {
            id: 'archive',
            label: t('file.archive.archiveButton'),
            icon: <CloseIcon aria-hidden />,
            serious: true,
            onSelect: () => {
              setArchiving(true);
            },
          },
        ];

  const openButton = (
    <Button
      variant="secondary"
      pending={opener.opening}
      onClick={() => {
        // A PDF or a photo opens in a new tab; a browser cannot show the others.
        if (shown) opener.open(file.id);
        else opener.save(file.id);
      }}
    >
      {shown ? <LookIcon aria-hidden /> : <DownloadIcon aria-hidden />}
      {t(recording ? 'file.downloadRecording' : shown ? 'file.openButton' : 'file.download')}
    </Button>
  );

  return (
    <Page
      title={file.title}
      width="detail"
      back={{
        href: filesHref(find),
        label: t(find === '' ? 'title' : 'file.backFound'),
      }}
      {...(file.state === 'indexed'
        ? {}
        : {
            badge: (
              <StatusBadge
                tone={
                  file.state === 'failed' ? 'danger' : file.state === 'waiting' ? 'info' : 'neutral'
                }
              >
                {t(`state.${file.state}`)}
              </StatusBadge>
            ),
          })}
      {...(correcting
        ? {
            primary: (
              <Button type="submit" form={CORRECT_FORM} pending={saving}>
                {t('correcting.saveButton')}
              </Button>
            ),
            secondary: (
              <Button
                variant="secondary"
                onClick={() => {
                  guard.ask(stopCorrecting);
                }}
              >
                {t('correcting.cancel')}
              </Button>
            ),
          }
        : {
            ...(opens ? { secondary: openButton } : {}),
            ...(more.length === 0
              ? {}
              : { more: <PageMore label={t('file.more', { title: file.title })} items={more} /> }),
          })}
    >
      {guard.question}
      <FailureMessage failure={opener.failure ?? again.failure} />
      <Standing file={file} />
      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-8">
          {recording && readable ? (
            <Section title={t('file.recording')}>
              <RecordingPlayer
                id={file.id}
                title={file.title}
                url={audio?.url}
                archived={audio?.archived === true}
                readAt={readAt}
                textId={WORDS_ID}
              />
            </Section>
          ) : null}
          {readable ? (
            <Section
              title={t(correcting ? 'file.correct' : recording ? 'file.said' : 'file.text')}
              {...(recording || text.total === 0 ? {} : { note: t('file.textNote') })}
            >
              <div ref={said} id={WORDS_ID} tabIndex={-1} className="min-w-0 outline-none">
                {correcting && keeper !== undefined ? (
                  <CorrectWords
                    file={file}
                    entityId={keeper.entityId}
                    onTouched={setTouched}
                    onPending={setSaving}
                    onSaved={(updated) => {
                      setFile((was) => ({ ...was, ...updated }));
                      stopCorrecting();
                      toast(t('correcting.saved'));
                    }}
                  />
                ) : recording && (text.total === 0 || waiting) ? (
                  // Not read yet, or just corrected: the words as they are kept.
                  <p className="break-words whitespace-pre-line">
                    {file.transcript ?? t(waiting ? 'file.transcribing' : 'file.noTranscript')}
                  </p>
                ) : (
                  <FileText initial={text} opened={part} find={find} />
                )}
              </div>
            </Section>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Section title={t('file.about')}>
            <Facts items={factsOf(file)} />
          </Section>
          {rules === undefined ? null : (
            <Section title={t('file.rules.title')}>
              <RulesOfFile rules={rules} />
            </Section>
          )}
        </div>
      </div>
      <Question
        open={archiving}
        onOpenChange={setArchiving}
        title={t('file.archive.title')}
        detail={t('file.archive.detail', { title: file.title })}
        confirmLabel={t('file.archive.archiveButton')}
        keepLabel={t('file.archive.keepIt')}
        serious
        pending={archive.pending}
        error={
          archive.failure === undefined ? undefined : <FailureMessage failure={archive.failure} />
        }
        failed={t('file.archive.failed')}
        onConfirm={() => {
          archive.run({ entityId: keeper?.entityId, knowledgeFileId: file.id }, () => {
            toast(t('file.archive.done'));
            router.push(filesHref());
          });
        }}
      />
    </Page>
  );

  function factsOf(of: KnowledgeFileFactsDto) {
    return [
      { id: 'for', label: t('list.for'), value: company ?? t('list.everyCompany') },
      // Who can find a file is said to those who may change it.
      ...(keeper === undefined
        ? []
        : [{ id: 'who', label: t('list.whoFinds'), value: t(`sensitivity.${of.sensitivity}`) }]),
      { id: 'kind', label: t('file.kind'), value: t(`source.${of.sourceType}`) },
      {
        id: 'added',
        label: t('list.added'),
        numeric: true,
        value: <time dateTime={of.createdAt}>{formatDate(of.createdAt)}</time>,
      },
      ...(of.addedByName === null
        ? []
        : [{ id: 'by', label: t('file.addedBy'), value: of.addedByName }]),
      ...(of.transcriptCorrectedAt === null
        ? []
        : [
            {
              id: 'corrected',
              label: t('file.correctedOn'),
              numeric: true,
              value: (
                <time dateTime={of.transcriptCorrectedAt}>
                  {formatDate(of.transcriptCorrectedAt)}
                </time>
              ),
            },
          ]),
    ];
  }
}

/** Where a file stands when it is not simply ready, and why, at the top of its page. */
function Standing({ file }: { file: KnowledgeFileDto }) {
  const t = useTranslations('knowledge.file');
  const why = file.errorReason === null ? undefined : <ErrorFact reason={file.errorReason} />;
  // Read out when it changes: the page reads the file again by itself.
  return (
    <div role="status" className="empty:hidden">
      {file.state === 'waiting' ? (
        <WaitBand tone="others" title={t('waiting.title')} detail={t('waiting.detail')} />
      ) : file.state === 'failed' ? (
        <WaitBand tone="failed" title={t('notRead')} detail={why} />
      ) : file.state === 'unavailable' ? (
        <WaitBand tone="others" title={t('waitsForSearch')} detail={why} />
      ) : file.state === 'archived' ? (
        <NoticeBand tone="plain" title={t('archived.title')} detail={t('archived.detail')} />
      ) : null}
    </div>
  );
}

/** The rules a file gave, each opening in the Playbook. */
function RulesOfFile({ rules }: { rules: RulesFromFileDto }) {
  const t = useTranslations('knowledge.file.rules');
  const playbook = useTranslations('playbook');
  return (
    <div className="flex flex-col gap-3">
      {rules.rules.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.rules.map((rule) => (
            <li key={rule.id} className="flex flex-col gap-0.5">
              <Link
                href={ruleHref(rule.id)}
                className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start break-words underline-offset-4 hover:underline"
              >
                {rule.title}
              </Link>
              <span className="text-text-muted text-body-dense">
                {playbook(`state.${rule.state}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rules.more ? (
        <p className="text-text-muted">{t('more', { count: rules.rules.length })}</p>
      ) : null}
      <Button asChild variant="secondary" size="sm" className="self-start">
        <Link href="/knowledge/playbook">{t('openPlaybook')}</Link>
      </Button>
    </div>
  );
}
