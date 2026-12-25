'use client';

import type {
  PrivacyRequestPageDto,
  PrivacyRequestRowDto,
  PrivacyRequestView,
} from '@shakti/contracts';
import { Button, DataGrid, EmptyState, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { listPrivacyRequests } from '../../actions/privacy';
import { formatDate } from '../../screens/format';
import {
  daysUntilDue,
  PRIVACY_STATE_TONE,
  PRIVACY_WAITS_TONE,
  privacyCaseHref,
} from '../../screens/privacy';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { DueWords } from './due-words';
import { usePrivacyDialogs } from './use-privacy-dialogs';
import { usePrivacyText } from './use-privacy-text';

const PAGE_SIZE = 50;

/** Logs a case as it reached the company, then opens its page. */
export function LogCase({ entityId }: { entityId: number }) {
  const t = useTranslations('privacy');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { dialogs, opening, ask } = usePrivacyDialogs();
  return (
    <>
      <Button
        ref={button}
        pending={opening}
        onClick={(event) => {
          ask(event.currentTarget, () => {
            setOpen(true);
          });
        }}
      >
        {t('logCase')}
      </Button>
      {open && dialogs !== undefined ? (
        <dialogs.LogCaseDialog
          entityId={entityId}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onLogged={(id) => {
            setOpen(false);
            router.push(privacyCaseHref(entityId, id));
          }}
        />
      ) : null}
    </>
  );
}

/**
 * A company's privacy cases (DP1), the open ones by the day each is due or every case: whose
 * records it is about first, then what they ask, the day it is due, in words once that is near,
 * and where it stands.
 */
export function PrivacyCases({
  initial,
  entityId,
  view,
  today,
}: {
  initial: PrivacyRequestPageDto;
  entityId: number;
  view: PrivacyRequestView;
  /** Today in India, as the server read it. */
  today: string;
}) {
  const t = useTranslations('privacy');
  const common = useTranslations('common');
  const text = usePrivacyText();
  const [rows, setRows] = useState(initial.items);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const { load, pending, failure } = useQuery<PrivacyRequestPageDto>();

  function personName(name: string | null): string {
    if (name === null) return t('personHidden');
    return name === '' ? t('personErased') : name;
  }

  const columns: DataGridColumn<PrivacyRequestRowDto>[] = [
    {
      id: 'person',
      header: t('columns.person'),
      primary: true,
      cell: (r) => (
        <span className="flex flex-col">
          <Link href={privacyCaseHref(entityId, r.id)} className="font-semibold">
            {personName(r.subject.name)}
          </Link>
          <span className="text-text-muted">{text.subject(r.subject.kind)}</span>
        </span>
      ),
    },
    {
      id: 'case',
      header: t('columns.case'),
      cell: (r) => (
        <span className="flex flex-col">
          <span>{text.kind(r.kind)}</span>
          <span className="text-text-muted">
            {t('receivedOn', { date: formatDate(r.receivedOn) })}
          </span>
        </span>
      ),
    },
    {
      id: 'due',
      header: t('columns.due'),
      cell: (r) => {
        const days = daysUntilDue(r, today);
        return (
          <span className="flex flex-col">
            {days === undefined ? null : <DueWords days={days} />}
            <span className={days === undefined ? undefined : 'text-text-muted'}>
              {formatDate(r.dueOn)}
            </span>
          </span>
        );
      },
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={PRIVACY_STATE_TONE[r.state]}>{text.state(r.state)}</StatusBadge>
          {r.waits === null ? null : (
            <StatusBadge tone={PRIVACY_WAITS_TONE[r.waits]}>{t(`waits.${r.waits}`)}</StatusBadge>
          )}
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FailureMessage failure={failure} />
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={pending && rows.length === 0}
        empty={<EmptyState message={view === 'open' ? t('emptyOpen') : t('empty')} />}
        loadMore={
          nextCursor === null
            ? undefined
            : {
                label: common('loadMore'),
                onLoadMore: () => {
                  load(
                    () =>
                      listPrivacyRequests({ entityId, view, limit: PAGE_SIZE, cursor: nextCursor }),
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
