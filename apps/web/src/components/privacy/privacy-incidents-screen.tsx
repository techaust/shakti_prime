'use client';

import type {
  PrivacyIncidentDto,
  PrivacyIncidentPageDto,
  PrivacyIncidentParty,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { listPrivacyIncidents } from '../../actions/privacy';
import { formatCount, formatDateTime } from '../../screens/format';
import { privacyIncidentHref, privacyIncidentsHref, privacyListHref } from '../../screens/privacy';
import { Page } from '../shell/page';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import type { LostPhone } from './privacy-dialogs';

const RecordIncidentDialog = dynamic(() =>
  import('./privacy-dialogs').then((m) => m.RecordIncidentDialog),
);
const NotifyDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.NotifyDialog));
const StepDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.StepDialog));

const PAGE_SIZE = 50;
const CHIP =
  'text-text-muted hover:bg-highlight hover:text-text aria-[current=page]:bg-highlight aria-[current=page]:text-text rounded-md px-3 py-1.5 font-medium';

/** When a party was told, or by when they are to be, marked once that time has passed. */
function Told({ told, due, late }: { told: string | null; due: string; late: boolean }) {
  const t = useTranslations('privacy.incidents');
  if (told !== null) return <span>{t('toldAt', { at: formatDateTime(told) })}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {t('toldBy', { at: formatDateTime(due) })}
      {late ? <StatusBadge tone="danger">{t('late')}</StatusBadge> : null}
    </span>
  );
}

/**
 * `/admin/privacy/incidents` (DP1): a company's privacy incidents, the latest found first, each
 * with by when the Board and the people affected are to be told and whether they were; the
 * Executive records a new one.
 */
export function PrivacyIncidentsScreen({
  initial,
  entityId,
  companies,
  canWrite,
  lost,
}: {
  initial: PrivacyIncidentPageDto;
  entityId: number;
  companies: Record<number, string>;
  canWrite: boolean;
  /** The lost phone the register was opened for: the entry opens with what is known of it. */
  lost?: LostPhone | undefined;
}) {
  const t = useTranslations('privacy.incidents');
  const common = useTranslations('common');
  const router = useRouter();
  const [rows, setRows] = useState(initial.items);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const { load, pending, failure } = useQuery<PrivacyIncidentPageDto>();
  const [open, setOpen] = useState(lost !== undefined);
  // Closed once, the button records any incident again.
  const [about, setAbout] = useState(lost);
  const recordButton = useRef<HTMLButtonElement>(null);

  const columns: DataGridColumn<PrivacyIncidentDto>[] = [
    {
      id: 'found',
      header: t('columns.found'),
      primary: true,
      cell: (i) => (
        <span className="flex flex-col">
          <Link
            href={privacyIncidentHref(entityId, i.id)}
            className="text-accent-text hover:underline"
          >
            {formatDateTime(i.detectedAt)}
          </Link>
          <span className="text-text-muted line-clamp-2 text-xs break-words">{i.nature}</span>
        </span>
      ),
    },
    {
      id: 'records',
      header: t('columns.records'),
      cell: (i) => formatCount(i.recordsAffected),
    },
    {
      id: 'board',
      header: t('columns.board'),
      cell: (i) => <Told told={i.boardNotifiedAt} due={i.boardDueAt} late={i.boardLate} />,
    },
    {
      id: 'people',
      header: t('columns.people'),
      cell: (i) => <Told told={i.peopleNotifiedAt} due={i.peopleDueAt} late={i.peopleLate} />,
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (i) =>
        i.closedAt === null ? (
          <StatusBadge tone="warning">{t('open')}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{t('closed')}</StatusBadge>
        ),
    },
  ];

  const ids = Object.keys(companies).map(Number);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {ids.length > 1 ? (
        <nav aria-label={t('companiesLabel')} className="flex flex-wrap gap-2 text-sm">
          {ids.map((id) => (
            <Link
              key={id}
              href={privacyIncidentsHref(id)}
              aria-current={id === entityId ? 'page' : undefined}
              className={CHIP}
            >
              {companies[id]}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={privacyListHref(entityId)} className="text-accent-text text-sm hover:underline">
          {t('casesLink')}
        </Link>
        {canWrite ? (
          <Button
            ref={recordButton}
            onClick={() => {
              setOpen(true);
            }}
          >
            {t('record')}
          </Button>
        ) : null}
      </div>
      <p className="text-text-muted text-sm">{t('deadlinesNote')}</p>
      <FailureMessage failure={failure} />
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={rows}
        rowKey={(i) => i.id}
        loading={pending && rows.length === 0}
        empty={<EmptyState message={t('empty')} />}
        loadMore={
          nextCursor === null
            ? undefined
            : {
                label: common('loadMore'),
                onLoadMore: () => {
                  load(
                    () => listPrivacyIncidents({ entityId, limit: PAGE_SIZE, cursor: nextCursor }),
                    (page) => {
                      setRows((all) => [...all, ...page.items]);
                      setNextCursor(page.nextCursor);
                    },
                  );
                },
                pending,
              }
        }
      />
      {open ? (
        <RecordIncidentDialog
          entityId={entityId}
          lost={about}
          returnFocusTo={() => [recordButton.current]}
          onClose={() => {
            setOpen(false);
            setAbout(undefined);
          }}
          onRecorded={(id, madeFor) => {
            setOpen(false);
            router.push(privacyIncidentHref(madeFor, id));
          }}
        />
      ) : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

type Open =
  | { kind: 'told'; party: PrivacyIncidentParty; returnFocusTo: ReturnFocusTo }
  | { kind: 'note' | 'close'; returnFocusTo: ReturnFocusTo }
  | undefined;

/**
 * One incident's page (DP1): what happened, the records affected, by when the Board and the
 * people affected are to be told and when they were, and every step of the response; the
 * Executive records who was told, adds a step and closes it.
 */
export function PrivacyIncidentScreen({
  incident,
  company,
  canWrite,
}: {
  incident: PrivacyIncidentDto;
  company: string;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy.incidents');
  const router = useRouter();
  const [open, setOpen] = useState<Open>();
  const boardButton = useRef<HTMLButtonElement>(null);
  const peopleButton = useRef<HTMLButtonElement>(null);
  const noteButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const live = incident.closedAt === null;
  const ref = { entityId: incident.entityId, incidentId: incident.id };

  function saved() {
    setOpen(undefined);
    router.refresh();
  }
  const close = () => {
    setOpen(undefined);
  };

  const actions = (
    <>
      <Button asChild variant="secondary">
        <Link href={privacyIncidentsHref(incident.entityId)}>{t('back')}</Link>
      </Button>
      {canWrite && live && incident.boardNotifiedAt === null ? (
        <Button
          ref={boardButton}
          onClick={() => {
            setOpen({ kind: 'told', party: 'board', returnFocusTo: () => [boardButton.current] });
          }}
        >
          {t('tellBoard')}
        </Button>
      ) : null}
      {canWrite && live && incident.peopleNotifiedAt === null ? (
        <Button
          ref={peopleButton}
          onClick={() => {
            setOpen({ kind: 'told', party: 'people', returnFocusTo: () => [peopleButton.current] });
          }}
        >
          {t('tellPeople')}
        </Button>
      ) : null}
      {canWrite && live ? (
        <Button
          ref={noteButton}
          variant="secondary"
          onClick={() => {
            setOpen({ kind: 'note', returnFocusTo: () => [noteButton.current] });
          }}
        >
          {t('addStep')}
        </Button>
      ) : null}
      {canWrite && live ? (
        <Button
          ref={closeButton}
          variant="secondary"
          onClick={() => {
            setOpen({ kind: 'close', returnFocusTo: () => [closeButton.current] });
          }}
        >
          {t('close')}
        </Button>
      ) : null}
    </>
  );

  return (
    <Page
      width="detail"
      title={t('pageTitle')}
      description={
        <span className="flex flex-wrap items-center gap-2">
          {live ? (
            <StatusBadge tone="warning">{t('open')}</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">{t('closed')}</StatusBadge>
          )}
          <span>{t('foundAt', { at: formatDateTime(incident.detectedAt), company })}</span>
        </span>
      }
      actions={actions}
    >
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label={t('fields.nature')}>{incident.nature}</Fact>
        <Fact label={t('fields.records')}>{formatCount(incident.recordsAffected)}</Fact>
        <Fact label={t('fields.board')}>
          <Told
            told={incident.boardNotifiedAt}
            due={incident.boardDueAt}
            late={incident.boardLate}
          />
        </Fact>
        <Fact label={t('fields.people')}>
          <Told
            told={incident.peopleNotifiedAt}
            due={incident.peopleDueAt}
            late={incident.peopleLate}
          />
        </Fact>
        {incident.phone === null ? null : (
          // fu-phone-empty: the one step nobody writes: the phone itself says when it is done.
          <Fact label={t('fields.phone')}>
            <span className="flex flex-wrap items-center gap-2">
              {incident.phone.emptiedAt !== null
                ? t('phoneEmptied', { at: formatDateTime(incident.phone.emptiedAt) })
                : t(incident.phone.takenBack ? 'phoneTakenBack' : 'phoneWaiting')}
              {incident.phone.takenBack ? (
                <StatusBadge tone="neutral">{t('phoneStopped')}</StatusBadge>
              ) : incident.phone.emptiedAt === null ? (
                <StatusBadge tone="warning">{t('phoneOpen')}</StatusBadge>
              ) : (
                <StatusBadge tone="success">{t('phoneDone')}</StatusBadge>
              )}
            </span>
          </Fact>
        )}
      </dl>
      <p className="text-text-muted text-sm">{t('deadlinesNote')}</p>
      <section className="flex flex-col gap-2" aria-labelledby="incident-steps">
        <h2 id="incident-steps" className="text-lg font-semibold">
          {t('stepsTitle')}
        </h2>
        {incident.steps.length === 0 ? (
          <p className="text-sm">{t('noSteps')}</p>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 ps-6">
            {incident.steps.map((s) => (
              <li key={s.at}>
                <span className="break-words whitespace-pre-line">{s.note}</span>
                <span className="text-text-muted block text-sm">
                  {s.by === null
                    ? formatDateTime(s.at)
                    : t('stepBy', { at: formatDateTime(s.at), name: s.by })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {open?.kind === 'told' ? (
        <NotifyDialog
          {...ref}
          party={open.party}
          returnFocusTo={open.returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === 'note' || open?.kind === 'close' ? (
        <StepDialog
          {...ref}
          mode={open.kind}
          returnFocusTo={open.returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
    </Page>
  );
}
