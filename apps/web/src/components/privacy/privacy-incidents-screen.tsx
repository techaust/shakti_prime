'use client';

import type { PrivacyIncidentDto, PrivacyIncidentPageDto } from '@shakti/contracts';
import { Button, DataGrid, EmptyState, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { listPrivacyIncidents } from '../../actions/privacy';
import { formatCount, formatDateTime } from '../../screens/format';
import { privacyIncidentHref } from '../../screens/privacy';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import type { LostPhone } from './privacy-dialogs';
import { ToldWhen } from './told-when';
import { usePrivacyDialogs } from './use-privacy-dialogs';

const PAGE_SIZE = 50;

/**
 * Records an incident as soon as it is found, then opens its page. On a page opened for a lost
 * phone (`lost`) the entry is for that phone, with what is known of it filled in, and opens by
 * itself; called off, the button opens it again.
 */
export function RecordIncident({
  entityId,
  lost,
}: {
  entityId: number;
  lost?: LostPhone | undefined;
}) {
  const t = useTranslations('privacy.incidents');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { dialogs, opening, ask } = usePrivacyDialogs();
  const toOpen = useRef(lost !== undefined);
  const show = () => {
    setOpen(true);
  };
  useEffect(() => {
    if (!toOpen.current) return;
    toOpen.current = false;
    // Whoever came here for the phone came for its entry, wherever the focus is meanwhile.
    ask(document.body, show);
  }, [ask]);
  return (
    <>
      <Button
        ref={button}
        pending={opening}
        onClick={(event) => {
          ask(event.currentTarget, show);
        }}
      >
        {t('record')}
      </Button>
      {open && dialogs !== undefined ? (
        <dialogs.RecordIncidentDialog
          entityId={entityId}
          lost={lost}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onRecorded={(id, madeFor) => {
            setOpen(false);
            router.push(privacyIncidentHref(madeFor, id));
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
      cell: (i) => (
        <ToldWhen
          told={i.boardNotifiedAt}
          due={i.boardDueAt}
          late={i.boardLate}
          closed={i.closedAt !== null}
        />
      ),
    },
    {
      id: 'people',
      header: t('columns.people'),
      cell: (i) => (
        <ToldWhen
          told={i.peopleNotifiedAt}
          due={i.peopleDueAt}
          late={i.peopleLate}
          closed={i.closedAt !== null}
        />
      ),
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
