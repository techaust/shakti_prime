'use client';

import type { PrivacyItemsDto, PrivacyRequestDto } from '@shakti/contracts';
import { Button, StatusBadge, toast, type ReturnFocusTo } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { openFile } from '../../actions/files';
import { exportPrivacyRequest, startPrivacyRequest } from '../../actions/privacy';
import { PRIVACY_EXPORT_SECTIONS } from '../../screens/contract-values';
import { formatCount, formatDate, formatDateTime } from '../../screens/format';
import {
  daysUntilDue,
  isClosed,
  PRIVACY_STATE_TONE,
  PRIVACY_WAITS_TONE,
  privacyCaseWait,
  privacyListHref,
} from '../../screens/privacy';
import { PageLayout } from '../shell/page-layout';
import { useReadAgain } from '../integrations/use-read-again';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { DueWords } from './due-words';
import { ErasureSection, type EraseQuestion } from './erasure-section';
import { usePrivacyDialogs } from './use-privacy-dialogs';
import { usePrivacyText } from './use-privacy-text';

type Open =
  | { kind: 'answer' | 'refuse'; returnFocusTo: ReturnFocusTo }
  | { kind: 'erase'; question: EraseQuestion; returnFocusTo: ReturnFocusTo }
  | undefined;

/**
 * A privacy case's page (DP1): what the person asked and when, the day it is due, where it
 * stands, what it waits for and who handles it; an access case's copy of the person's records
 * (asked for, being prepared, ready to download until it expires); an erasure case's erasure
 * (`ErasureSection`); and, for the Executive, the case's next steps.
 */
export function PrivacyCaseScreen({
  request,
  facts,
  before,
  waits,
  told,
  companies,
  askDays,
  canWrite,
  today,
}: {
  request: PrivacyRequestDto;
  /** What the case says of itself (`CaseFacts`), drawn on the server. */
  facts: ReactNode;
  /** What an erasure in hand shows first; undefined for any other case, or when it could not be read. */
  before: PrivacyItemsDto | undefined;
  /** What waits for an order and what was written since, drawn on the server. */
  waits: ReactNode;
  /** What the case tells of its erasure, or of what its copy leaves out, drawn on the server. */
  told: ReactNode;
  /** The viewer's companies by name. */
  companies: Readonly<Record<number, string>>;
  /** Today in India, as the server read it. */
  today: string;
  /** The days a question to the assistant is kept after it was last used. */
  askDays: number;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  const router = useRouter();
  const readAgain = useReadAgain();
  const [open, setOpen] = useState<Open>();
  const answerButton = useRef<HTMLButtonElement>(null);
  const refuseButton = useRef<HTMLButtonElement>(null);
  const start = useCommand(startPrivacyRequest);
  const copy = useCommand(exportPrivacyRequest);
  const download = useQuery<{ url: string }>();
  const ref = { entityId: request.entityId, requestId: request.id };
  const inHand = request.state === 'in_progress';
  const closed = isClosed(request.state);
  // Fetched once the page is there, so that a press with no signal still opens the question.
  const { dialogs, opening, ask } = usePrivacyDialogs({ early: canWrite && !closed });
  // What an open order holds back keeps the case open; an erasure case is answered once erased.
  const held = (request.erasure?.waiting.length ?? 0) > 0;
  const answerable = !held && (request.kind !== 'erasure' || request.erasedAt !== null);
  const wait = privacyCaseWait(request);
  const days = daysUntilDue(request, today);
  const exported = request.export;

  function saved() {
    setOpen(undefined);
    router.refresh();
  }

  return (
    <PageLayout
      width="detail"
      back={{ href: privacyListHref(request.entityId), label: t('back') }}
      title={text.kind(request.kind)}
      badge={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={PRIVACY_STATE_TONE[request.state]}>
            {text.state(request.state)}
          </StatusBadge>
          {request.waits === null ? null : (
            <StatusBadge tone={PRIVACY_WAITS_TONE[request.waits]}>
              {t(`waits.${request.waits}`)}
            </StatusBadge>
          )}
        </span>
      }
      description={t('case.receivedBy', {
        date: formatDate(request.receivedOn),
        company: companies[request.entityId] ?? '',
      })}
      primary={
        !canWrite || closed || (inHand && !answerable) ? undefined : inHand ? (
          <Button
            ref={answerButton}
            pending={opening}
            onClick={(event) => {
              ask(event.currentTarget, () => {
                setOpen({ kind: 'answer', returnFocusTo: () => [answerButton.current] });
              });
            }}
          >
            {t('case.markAnswered')}
          </Button>
        ) : (
          <Button
            pending={start.pending}
            onClick={() => {
              start.run(ref, () => {
                toast.success(t('case.started'));
                router.refresh();
              });
            }}
          >
            {t('case.startWork')}
          </Button>
        )
      }
      secondary={
        !canWrite || closed || request.erasedAt !== null ? undefined : (
          <Button
            ref={refuseButton}
            pending={opening}
            variant="secondary"
            onClick={(event) => {
              ask(event.currentTarget, () => {
                setOpen({ kind: 'refuse', returnFocusTo: () => [refuseButton.current] });
              });
            }}
          >
            {t('case.refuseCase')}
          </Button>
        )
      }
    >
      <FailureMessage failure={start.failure} />
      {wait === undefined ? null : (
        <WaitBand
          tone={canWrite && wait !== 'copyComing' ? 'you' : 'others'}
          title={t(`waits.${wait}.title`)}
          detail={t(`waits.${wait}.detail`)}
          who={
            days === undefined ? (
              t('dueBy', { date: formatDate(request.dueOn) })
            ) : (
              <DueWords days={days} />
            )
          }
        />
      )}
      {facts}
      {request.kind === 'access' ? (
        <Section title={t('copy.title')}>
          {exported === null ? (
            <p>{inHand ? t('copy.none') : t('copy.startFirst')}</p>
          ) : exported.expired ? (
            <p>
              {t('copy.expired', {
                date: formatDateTime(exported.expiresAt ?? exported.requestedAt),
              })}
            </p>
          ) : exported.fileId === null ? (
            <p role="status">{t('copy.preparing', { at: formatDateTime(exported.requestedAt) })}</p>
          ) : (
            <>
              <p>{t('copy.ready', { until: formatDateTime(exported.expiresAt ?? '') })}</p>
              <ul className="flex list-disc flex-col gap-1 ps-6">
                {PRIVACY_EXPORT_SECTIONS.filter((s) => (exported.counts?.[s] ?? 0) > 0).map((s) => (
                  <li key={s}>
                    {t('copy.part', {
                      part: t(`parts.${s}`),
                      count: exported.counts?.[s] ?? 0,
                      shown: formatCount(exported.counts?.[s] ?? 0),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
          <FailureMessage failure={copy.failure ?? download.failure} />
          <div className="flex flex-wrap gap-2">
            {exported?.fileId === null || exported?.fileId === undefined ? null : (
              <Button
                variant="secondary"
                pending={download.pending}
                onClick={() => {
                  const fileId = exported.fileId;
                  if (fileId === null) return;
                  download.load(
                    () => openFile(fileId, true),
                    ({ url }) => {
                      window.location.assign(url);
                    },
                  );
                }}
              >
                {t('copy.downloadCopy')}
              </Button>
            )}
            {exported?.fileId === null && !exported.expired ? (
              <Button variant="secondary" onClick={readAgain}>
                {t('copy.checkAgain')}
              </Button>
            ) : null}
            {canWrite &&
            inHand &&
            (exported === null || exported.expired || exported.fileId !== null) ? (
              <Button
                variant="secondary"
                pending={copy.pending}
                onClick={() => {
                  copy.run(ref, () => {
                    toast.success(t('copy.asked'));
                    router.refresh();
                  });
                }}
              >
                {exported === null ? t('copy.prepareCopy') : t('copy.prepareNewCopy')}
              </Button>
            ) : null}
          </div>
          {told}
        </Section>
      ) : null}
      {request.kind === 'erasure' ? (
        <ErasureSection
          request={request}
          before={before}
          waits={waits}
          told={told}
          companies={companies}
          canWrite={canWrite}
          onErase={(question) => {
            ask(question.button, () => {
              setOpen({ kind: 'erase', question, returnFocusTo: () => [question.button] });
            });
          }}
        />
      ) : null}
      {open?.kind === 'answer' && dialogs !== undefined ? (
        <dialogs.AnswerDialog
          askDays={askDays}
          {...ref}
          erasure={request.erasure}
          returnFocusTo={open.returnFocusTo}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === 'refuse' && dialogs !== undefined ? (
        <dialogs.RefuseDialog
          {...ref}
          returnFocusTo={open.returnFocusTo}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === 'erase' && dialogs !== undefined ? (
        <dialogs.EraseDialog
          request={request}
          question={open.question}
          returnFocusTo={open.returnFocusTo}
          onChanged={() => {
            router.refresh();
          }}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
    </PageLayout>
  );
}
