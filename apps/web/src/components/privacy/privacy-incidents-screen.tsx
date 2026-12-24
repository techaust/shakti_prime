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
import { Facts } from '@shakti/ui/facts';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { listPrivacyIncidents } from '../../actions/privacy';
import { formatCount, formatDateTime } from '../../screens/format';
import { privacyIncidentHref, privacyIncidentsHref } from '../../screens/privacy';
import { Page } from '../shell/page';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

const RecordIncidentDialog = dynamic(() =>
  import('./privacy-dialogs').then((m) => m.RecordIncidentDialog),
);
const NotifyDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.NotifyDialog));
const StepDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.StepDialog));

const PAGE_SIZE = 50;

/** Records that a party has been told; it says which button to go back to when it is called off. */
function TellButton({
  party,
  main,
  onPress,
}: {
  party: PrivacyIncidentParty;
  main: boolean;
  onPress: (button: HTMLButtonElement) => void;
}) {
  const t = useTranslations('privacy.incidents');
  return (
    <Button
      variant={main ? 'primary' : 'secondary'}
      onClick={(event) => {
        onPress(event.currentTarget);
      }}
    >
      {t(party === 'board' ? 'tellBoard' : 'tellPeople')}
    </Button>
  );
}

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

/** Records an incident as soon as it is found, then opens its page. */
export function RecordIncident({ entityId }: { entityId: number }) {
  const t = useTranslations('privacy.incidents');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('record')}
      </Button>
      {open ? (
        <RecordIncidentDialog
          entityId={entityId}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onRecorded={(id) => {
            setOpen(false);
            router.push(privacyIncidentHref(entityId, id));
          }}
        />
      ) : null}
    </>
  );
}

/**
 * `/admin/privacy/incidents` (DP1): a company's privacy incidents, the latest found first, each
 * with by when the Board and the people affected are to be told and whether they were.
 */
export function PrivacyIncidentsScreen({
  initial,
  entityId,
}: {
  initial: PrivacyIncidentPageDto;
  entityId: number;
}) {
  const t = useTranslations('privacy.incidents');
  const common = useTranslations('common');
  const [rows, setRows] = useState(initial.items);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const { load, pending, failure } = useQuery<PrivacyIncidentPageDto>();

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
          <span className="text-text-muted line-clamp-2 break-words">{i.nature}</span>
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

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-text-muted">{t('deadlinesNote')}</p>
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
  const shell = useTranslations('shell');
  const router = useRouter();
  const [open, setOpen] = useState<Open>();
  const more = useRef<HTMLButtonElement>(null);
  const live = incident.closedAt === null;
  const peopleTold = incident.peopleNotifiedAt !== null;
  /** Who is to be told next; no one once both know, and then the incident waits for its close. */
  const next: PrivacyIncidentParty | undefined =
    incident.boardNotifiedAt === null ? 'board' : peopleTold ? undefined : 'people';
  const ref = { entityId: incident.entityId, incidentId: incident.id };

  function saved() {
    setOpen(undefined);
    router.refresh();
  }
  const close = () => {
    setOpen(undefined);
  };

  const tell = (party: PrivacyIncidentParty) => (
    <TellButton
      party={party}
      main={party === next}
      onPress={(button) => {
        setOpen({ kind: 'told', party, returnFocusTo: () => [button, more.current] });
      }}
    />
  );
  function openUnderMore(kind: 'note' | 'close') {
    setOpen({ kind, returnFocusTo: () => [more.current] });
  }

  return (
    <Page
      width="detail"
      back={{ href: privacyIncidentsHref(incident.entityId), label: t('back') }}
      title={t('pageTitle')}
      badge={
        live ? (
          <StatusBadge tone="warning">{t('open')}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{t('closed')}</StatusBadge>
        )
      }
      description={t('foundAt', { at: formatDateTime(incident.detectedAt), company })}
      primary={
        !canWrite || !live ? undefined : next === undefined ? (
          <Button
            onClick={() => {
              openUnderMore('close');
            }}
          >
            {t('close')}
          </Button>
        ) : (
          tell(next)
        )
      }
      secondary={canWrite && live && next === 'board' && !peopleTold ? tell('people') : undefined}
      more={
        canWrite && live ? (
          <MoreMenu
            label={t('more')}
            buttonRef={more}
            failed={shell('moreFailed')}
            items={[
              {
                id: 'note',
                label: t('addStep'),
                onSelect: () => {
                  openUnderMore('note');
                },
              },
              ...(next === undefined
                ? []
                : [
                    {
                      id: 'close',
                      label: t('close'),
                      serious: true,
                      onSelect: () => {
                        openUnderMore('close');
                      },
                    },
                  ]),
            ]}
          />
        ) : undefined
      }
    >
      {!live ? null : (
        <WaitBand
          tone={canWrite ? 'you' : 'others'}
          title={t(`waits.${next ?? 'toClose'}`)}
          detail={
            next === undefined ? (
              t('waits.closeDetail')
            ) : (
              <Told
                told={null}
                due={next === 'board' ? incident.boardDueAt : incident.peopleDueAt}
                late={next === 'board' ? incident.boardLate : incident.peopleLate}
              />
            )
          }
        />
      )}
      <Facts
        items={[
          {
            id: 'nature',
            label: t('fields.nature'),
            value: <span className="whitespace-pre-line">{incident.nature}</span>,
          },
          {
            id: 'records',
            label: t('fields.records'),
            value: formatCount(incident.recordsAffected),
          },
          {
            id: 'board',
            label: t('fields.board'),
            value: (
              <Told
                told={incident.boardNotifiedAt}
                due={incident.boardDueAt}
                late={incident.boardLate}
              />
            ),
          },
          {
            id: 'people',
            label: t('fields.people'),
            value: (
              <Told
                told={incident.peopleNotifiedAt}
                due={incident.peopleDueAt}
                late={incident.peopleLate}
              />
            ),
          },
        ]}
      />
      <p className="text-text-muted">{t('deadlinesNote')}</p>
      <Section title={t('stepsTitle')}>
        {incident.steps.length === 0 ? (
          <p>{t('noSteps')}</p>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 ps-6">
            {incident.steps.map((s) => (
              <li key={s.at}>
                <span className="break-words whitespace-pre-line">{s.note}</span>
                <span className="text-text-muted block">
                  {s.by === null
                    ? formatDateTime(s.at)
                    : t('stepBy', { at: formatDateTime(s.at), name: s.by })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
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
