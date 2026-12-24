'use client';

import type { PrivacyItemsDto, PrivacyRequestDto } from '@shakti/contracts';
import { Button, StatusBadge, toast, useDeferredPart, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { openFile } from '../../actions/files';
import { exportPrivacyRequest, startPrivacyRequest } from '../../actions/privacy';
import { PRIVACY_EXPORT_SECTIONS } from '../../screens/contract-values';
import { formatCount, formatDate, formatDateTime } from '../../screens/format';
import { PRIVACY_STATE_TONE, privacyListHref, privacySubjectHref } from '../../screens/privacy';
import { Page } from '../shell/page';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { ErasureSection, type EraseQuestion } from './erasure-section';
import { usePrivacyText } from './use-privacy-text';

// The dialogs load on first use, so the page ships only what it shows.
const loadDialogs = () => import('./privacy-dialogs');

type Open =
  | { kind: 'answer' | 'refuse'; returnFocusTo: ReturnFocusTo }
  | { kind: 'erase'; question: EraseQuestion; returnFocusTo: ReturnFocusTo }
  | undefined;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/**
 * A privacy case's page (DP1): what the person asked and when, the day it is due, where it
 * stands and who handles it; an access case's copy of the person's records (asked for, being
 * prepared, ready to download until it expires); an erasure case's erasure (`ErasureSection`); and, for the Executive, the case's next steps.
 */
export function PrivacyCaseScreen({
  request,
  before,
  told,
  companies,
  canWrite,
}: {
  request: PrivacyRequestDto;
  /** What an erasure in hand shows first; undefined for any other case, or when it could not be read. */
  before: PrivacyItemsDto | undefined;
  /** What the case tells of its erasure, drawn on the server. */
  told: ReactNode;
  /** The viewer's companies by name. */
  companies: Readonly<Record<number, string>>;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  const router = useRouter();
  const common = useTranslations('common');
  const [open, setOpen] = useState<Open>();
  const [Dialogs, setDialogs] = useState<Awaited<ReturnType<typeof loadDialogs>>>();
  const dialogs = useDeferredPart(loadDialogs);
  const answerButton = useRef<HTMLButtonElement>(null);
  const refuseButton = useRef<HTMLButtonElement>(null);
  const start = useCommand(startPrivacyRequest);
  const ask = useCommand(exportPrivacyRequest);
  const download = useQuery<{ url: string }>();
  const ref = { entityId: request.entityId, requestId: request.id };
  const inHand = request.state === 'in_progress';
  const closed = request.state === 'answered' || request.state === 'refused';
  const subjectHref = privacySubjectHref(request.subject, request.entityId);
  const person =
    request.subject.name === null
      ? t('personHidden')
      : request.subject.name === ''
        ? t('personErased')
        : request.subject.name;
  // Two people of one name are told apart here and in the last question, as in the finder.
  const known = [
    request.subjectCustomer === null
      ? undefined
      : request.subject.kind === 'employee'
        ? request.subjectCustomer
        : t('case.onCustomer', { name: request.subjectCustomer }),
    request.subjectPhoneLast4 === null
      ? undefined
      : t('dialogs.phoneEnding', { digits: request.subjectPhoneLast4 }),
  ]
    .filter((x) => x !== undefined)
    .join(', ');
  const exported = request.export;
  const company = companies[request.entityId] ?? '';
  // What an open order holds back keeps the case open; an erasure case is answered once erased.
  const held = (request.erasure?.waiting.length ?? 0) > 0;
  const answerable = !held && (request.kind !== 'erasure' || request.erasedAt !== null);

  // Fetched once the page is there, so that a press with no signal still opens the question.
  const { preload } = dialogs;
  const steps = canWrite && !closed;
  useEffect(() => {
    if (steps) preload();
  }, [steps, preload]);

  function openDialog(next: Exclude<Open, undefined>, button: HTMLButtonElement | null) {
    dialogs.request(
      button === null ? [] : [button],
      (part) => {
        setDialogs(() => part);
        setOpen(next);
      },
      () => {
        toast.error(common('openFailed'));
      },
    );
  }

  function saved() {
    setOpen(undefined);
    router.refresh();
  }

  const actions = (
    <>
      <Button asChild variant="secondary">
        <Link href={privacyListHref(request.entityId)}>{t('back')}</Link>
      </Button>
      {canWrite && request.state === 'received' ? (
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
      ) : null}
      {canWrite && inHand && answerable ? (
        <Button
          ref={answerButton}
          onClick={() => {
            openDialog(
              { kind: 'answer', returnFocusTo: () => [answerButton.current] },
              answerButton.current,
            );
          }}
        >
          {t('case.markAnswered')}
        </Button>
      ) : null}
      {canWrite && !closed && request.erasedAt === null ? (
        <Button
          ref={refuseButton}
          variant="secondary"
          onClick={() => {
            openDialog(
              { kind: 'refuse', returnFocusTo: () => [refuseButton.current] },
              refuseButton.current,
            );
          }}
        >
          {t('case.refuseCase')}
        </Button>
      ) : null}
    </>
  );

  return (
    <Page
      width="detail"
      title={t('case.title', { kind: text.kind(request.kind) })}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={PRIVACY_STATE_TONE[request.state]}>
            {text.state(request.state)}
          </StatusBadge>
          {request.overdue ? <StatusBadge tone="danger">{t('overdue')}</StatusBadge> : null}
          <span>{t('case.receivedBy', { date: formatDate(request.receivedOn), company })}</span>
        </span>
      }
      actions={actions}
    >
      <FailureMessage failure={start.failure} />
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label={t('case.person')}>
          {subjectHref === null ? (
            person
          ) : (
            <Link href={subjectHref} className="text-accent-text hover:underline">
              {person}
            </Link>
          )}
          <span className="text-text-muted block text-sm">
            {text.subject(request.subject.kind)}
          </span>
          {known === '' ? null : <span className="text-text-muted block text-sm">{known}</span>}
        </Fact>
        <Fact label={t('case.due')}>{formatDate(request.dueOn)}</Fact>
        <Fact label={t('case.details')}>{request.details}</Fact>
        <Fact label={t('case.handledBy')}>{request.handledBy ?? t('case.notTaken')}</Fact>
        {request.answer === null ? null : (
          <Fact label={t('case.answerShown')}>{request.answer}</Fact>
        )}
        {request.refusedReason === null ? null : (
          <Fact label={t('case.refusedReason')}>{request.refusedReason}</Fact>
        )}
      </dl>
      <p className="text-text-muted text-sm">{t('case.dueNote')}</p>
      {request.kind === 'correction' && !closed ? (
        <p className="text-sm">{t('case.correctionNote')}</p>
      ) : null}
      {request.kind === 'access' ? (
        <section className="flex flex-col gap-2" aria-labelledby="case-copy">
          <h2 id="case-copy" className="text-lg font-semibold">
            {t('copy.title')}
          </h2>
          {exported === null ? (
            <p className="text-sm">{inHand ? t('copy.none') : t('copy.startFirst')}</p>
          ) : exported.expired ? (
            <p className="text-sm">
              {t('copy.expired', {
                date: formatDateTime(exported.expiresAt ?? exported.requestedAt),
              })}
            </p>
          ) : exported.fileId === null ? (
            <p role="status" className="text-sm">
              {t('copy.preparing', { at: formatDateTime(exported.requestedAt) })}
            </p>
          ) : (
            <>
              <p className="text-sm">
                {t('copy.ready', { until: formatDateTime(exported.expiresAt ?? '') })}
              </p>
              <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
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
          <FailureMessage failure={ask.failure ?? download.failure} />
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
              <Button
                variant="secondary"
                onClick={() => {
                  router.refresh();
                }}
              >
                {t('copy.checkAgain')}
              </Button>
            ) : null}
            {canWrite &&
            inHand &&
            (exported === null || exported.expired || exported.fileId !== null) ? (
              <Button
                pending={ask.pending}
                onClick={() => {
                  ask.run(ref, () => {
                    toast.success(t('copy.asked'));
                    router.refresh();
                  });
                }}
              >
                {exported === null ? t('copy.prepareCopy') : t('copy.prepareNewCopy')}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
      {request.kind === 'erasure' ? (
        <ErasureSection
          request={request}
          before={before}
          told={told}
          companies={companies}
          canWrite={canWrite}
          onErase={(question) => {
            openDialog(
              { kind: 'erase', question, returnFocusTo: () => [question.button] },
              question.button,
            );
          }}
        />
      ) : null}
      {open?.kind === 'answer' && Dialogs !== undefined ? (
        <Dialogs.AnswerDialog
          {...ref}
          erasure={request.erasure}
          returnFocusTo={open.returnFocusTo}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === 'refuse' && Dialogs !== undefined ? (
        <Dialogs.RefuseDialog
          {...ref}
          returnFocusTo={open.returnFocusTo}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === 'erase' && Dialogs !== undefined ? (
        <Dialogs.EraseDialog
          {...ref}
          person={person}
          known={known}
          staff={request.subject.kind === 'employee'}
          joined={request.joinedCustomers}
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
    </Page>
  );
}
