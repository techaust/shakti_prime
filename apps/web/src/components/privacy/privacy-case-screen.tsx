'use client';

import type { PrivacyRequestDto } from '@shakti/contracts';
import { Button, StatusBadge, toast, type ReturnFocusTo } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { openFile } from '../../actions/files';
import { exportPrivacyRequest, startPrivacyRequest } from '../../actions/privacy';
import { PRIVACY_ERASED_RECORDS, PRIVACY_EXPORT_SECTIONS } from '../../screens/contract-values';
import { formatCount, formatDate, formatDateTime } from '../../screens/format';
import {
  daysUntilDue,
  isClosed,
  PRIVACY_STATE_TONE,
  privacyCaseWait,
  privacyListHref,
  privacySubjectHref,
} from '../../screens/privacy';
import { Page } from '../shell/page';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { DueWords } from './due-words';
import { usePrivacyDialogs } from './use-privacy-dialogs';
import { usePrivacyText } from './use-privacy-text';

type Open = { kind: 'answer' | 'refuse' | 'erase'; returnFocusTo: ReturnFocusTo } | undefined;

/**
 * A privacy case's page (DP1): what the person asked and when, the day it is due, where it
 * stands, what it waits for and who handles it; an access case's copy of the person's records (asked for, being
 * prepared, ready to download until it expires); an erasure case's erasure, with its confirmation
 * and what a law kept with why; and, for the Executive, the case's next steps.
 */
export function PrivacyCaseScreen({
  request,
  company,
  canWrite,
  today,
}: {
  request: PrivacyRequestDto;
  company: string;
  /** Today in India, as the server read it. */
  today: string;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  const router = useRouter();
  const [open, setOpen] = useState<Open>();
  const answerButton = useRef<HTMLButtonElement>(null);
  const refuseButton = useRef<HTMLButtonElement>(null);
  const eraseButton = useRef<HTMLButtonElement>(null);
  const { dialogs, opening, ask } = usePrivacyDialogs();
  const start = useCommand(startPrivacyRequest);
  const copy = useCommand(exportPrivacyRequest);
  const download = useQuery<{ url: string }>();
  const ref = { entityId: request.entityId, requestId: request.id };
  const inHand = request.state === 'in_progress';
  const closed = isClosed(request.state);
  const wait = privacyCaseWait(request);
  const days = daysUntilDue(request, today);
  const subjectHref = privacySubjectHref(request.subject, request.entityId);
  const person =
    request.subject.name === null
      ? t('personHidden')
      : request.subject.name === ''
        ? t('personErased')
        : request.subject.name;
  const exported = request.export;

  function saved() {
    setOpen(undefined);
    router.refresh();
  }

  return (
    <Page
      width="detail"
      back={{ href: privacyListHref(request.entityId), label: t('back') }}
      title={text.kind(request.kind)}
      badge={
        <StatusBadge tone={PRIVACY_STATE_TONE[request.state]}>
          {text.state(request.state)}
        </StatusBadge>
      }
      description={t('case.receivedBy', { date: formatDate(request.receivedOn), company })}
      primary={
        !canWrite || closed ? undefined : inHand ? (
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
        !canWrite || closed ? undefined : (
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
      <div className="max-w-form">
        <Facts
          items={[
            {
              id: 'person',
              label: t('case.person'),
              value: (
                <>
                  {subjectHref === null ? person : <Link href={subjectHref}>{person}</Link>}
                  <span className="text-text-muted block">
                    {text.subject(request.subject.kind)}
                  </span>
                </>
              ),
            },
            { id: 'due', label: t('case.due'), value: formatDate(request.dueOn) },
            {
              id: 'details',
              label: t('case.details'),
              value: <span className="whitespace-pre-line">{request.details}</span>,
            },
            {
              id: 'handledBy',
              label: t('case.handledBy'),
              value: request.handledBy ?? t('case.notTaken'),
            },
            ...(request.answer === null
              ? []
              : [
                  {
                    id: 'answer',
                    label: t('case.answerShown'),
                    value: <span className="whitespace-pre-line">{request.answer}</span>,
                  },
                ]),
            ...(request.refusedReason === null
              ? []
              : [
                  {
                    id: 'refused',
                    label: t('case.refusedReason'),
                    value: <span className="whitespace-pre-line">{request.refusedReason}</span>,
                  },
                ]),
          ]}
        />
      </div>
      <p className="text-text-muted">{t('case.dueNote')}</p>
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
        </Section>
      ) : null}
      {request.kind === 'erasure' ? (
        <Section title={t('erasure.title')}>
          {request.erasure === null || request.erasedAt === null ? (
            <>
              <p>{inHand ? t('erasure.notYet') : t('erasure.startFirst')}</p>
              {canWrite && inHand ? (
                <Button
                  ref={eraseButton}
                  pending={opening}
                  variant="danger"
                  className="self-start"
                  onClick={(event) => {
                    ask(event.currentTarget, () => {
                      setOpen({ kind: 'erase', returnFocusTo: () => [eraseButton.current] });
                    });
                  }}
                >
                  {t('erasure.eraseRecords')}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <p>{t('erasure.done', { at: formatDateTime(request.erasedAt) })}</p>
              <h3 className="font-medium">{t('erasure.erasedTitle')}</h3>
              {PRIVACY_ERASED_RECORDS.some((r) => (request.erasure?.erased[r] ?? 0) > 0) ? (
                <ul className="flex list-disc flex-col gap-1 ps-6">
                  {PRIVACY_ERASED_RECORDS.filter((r) => (request.erasure?.erased[r] ?? 0) > 0).map(
                    (r) => (
                      <li key={r}>
                        {t(`erased.${r}`, {
                          count: request.erasure?.erased[r] ?? 0,
                          shown: formatCount(request.erasure?.erased[r] ?? 0),
                        })}
                      </li>
                    ),
                  )}
                </ul>
              ) : (
                <p>{t('erasure.nothingErased')}</p>
              )}
              <h3 className="font-medium">{t('erasure.keptTitle')}</h3>
              <ul className="flex list-disc flex-col gap-1 ps-6">
                {request.erasure.kept.map((k) => (
                  <li key={`${k.record}:${k.reason}`}>
                    {t('erasure.keptLine', {
                      record: text.kept(k.record),
                      why: text.why(k.reason),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      ) : null}
      {open?.kind === 'answer' && dialogs !== undefined ? (
        <dialogs.AnswerDialog
          {...ref}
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
          {...ref}
          person={person}
          joined={request.joinedCustomers}
          returnFocusTo={open.returnFocusTo}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={saved}
        />
      ) : null}
    </Page>
  );
}
