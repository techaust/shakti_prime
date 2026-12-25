'use client';

import type { AuditLogDto, AuditPageDto, AuditQueryInput } from '@shakti/contracts';
import { Button, StatusBadge, toast, useDeferredPart, useFocusTargets } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { listAuditLog } from '../../actions/admin';
import { actionKey } from '../../screens/audit';
import { formatDateTime } from '../../screens/format';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { OUTCOME_TONE } from './outcome';

/** The detail sheet of one row, fetched when a row is first opened rather than with the page. */
const loadSheet = () => import('./activity-details').then((m) => m.ActivityDetailsSheet);
type DetailsSheet = Awaited<ReturnType<typeof loadSheet>>;

/**
 * What was done, newest first: who, then what they did, with the details of one row in a sheet. On
 * a phone each row is two lines, and the whole row opens its details.
 */
export function ActivityList({
  initial,
  asked,
  companies,
  programs,
  screenNames,
}: {
  initial: AuditPageDto;
  /** What the page asked for, for the rows after these. */
  asked: AuditQueryInput;
  companies: Record<number, string>;
  /** What did it when no person did, by its id: the assistants and the system itself. */
  programs: Record<string, string>;
  /** Every screen's name by its id: this page alone names screens its reader may not open. */
  screenNames: Record<string, string>;
}) {
  const t = useTranslations('activity');
  const common = useTranslations('common');
  const [rows, setRows] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [open, setOpen] = useState<AuditLogDto | undefined>();
  const [Sheet, setSheet] = useState<DetailsSheet>();
  const [opening, setOpening] = useState<string>();
  const sheet = useDeferredPart(loadSheet);
  // Focus goes back to the row's own button, in the table or the phone's list that shows.
  const buttons = useFocusTargets<string>();
  const more = useQuery<AuditPageDto>();
  const who = (row: AuditLogDto) =>
    programs[row.actorPrincipalId ?? ''] ?? row.actorName ?? t('system');
  const what = (row: AuditLogDto) => t(`actions.${actionKey(row.command)}`);
  const where = (row: AuditLogDto) =>
    row.entityId === null ? t('noCompany') : (companies[row.entityId] ?? t('noCompany'));
  const result = (row: AuditLogDto) => (
    <StatusBadge tone={OUTCOME_TONE[row.outcome]}>{t(`outcome.${row.outcome}`)}</StatusBadge>
  );

  const view = (row: AuditLogDto, pressed: HTMLElement) => {
    setOpening(row.id);
    sheet.request(
      [pressed],
      (part) => {
        setSheet(() => part);
        setOpen(row);
      },
      () => {
        toast.error(common('openFailed'));
      },
    );
  };

  if (rows.length === 0) return <p className="text-text-muted">{t('empty')}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-md:hidden">
        <PlainTable
          caption={t('caption')}
          rows={rows}
          rowKey={(r) => r.id}
          actions={{
            label: t('columns.details'),
            cell: (r) => (
              <Button
                ref={buttons.ref(r.id)}
                variant="ghost"
                size="sm"
                pending={sheet.pending && opening === r.id}
                aria-label={t('viewLabel', { action: what(r), time: formatDateTime(r.createdAt) })}
                onClick={(event) => {
                  view(r, event.currentTarget);
                }}
              >
                {t('view')}
              </Button>
            ),
          }}
          columns={[
            {
              id: 'person',
              header: t('columns.person'),
              primary: true,
              cell: (r) => <span className="font-semibold">{who(r)}</span>,
            },
            { id: 'action', header: t('columns.action'), cell: what },
            { id: 'company', header: t('columns.company'), cell: where },
            {
              id: 'when',
              header: t('columns.when'),
              numeric: true,
              cell: (r) => <DateTime value={r.createdAt} />,
            },
            { id: 'outcome', header: t('columns.outcome'), cell: result },
          ]}
        />
      </div>
      <ul aria-label={t('caption')} className="divide-border flex flex-col divide-y md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              ref={buttons.ref(r.id)}
              aria-haspopup="dialog"
              className="hover:bg-surface-2 flex min-h-control-phone w-full flex-col gap-0.5 py-2.5 text-left"
              aria-busy={sheet.pending && opening === r.id}
              onClick={(event) => {
                view(r, event.currentTarget);
              }}
            >
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className="min-w-0 font-semibold break-words">{who(r)}</span>
                <span className="text-text-muted shrink-0">
                  <DateTime value={r.createdAt} />
                </span>
              </span>
              <span className="flex w-full items-center justify-between gap-3">
                <span className="min-w-0 break-words">{what(r)}</span>
                {r.outcome === 'ok' ? null : result(r)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <FailureMessage failure={more.failure} />
      {cursor === null ? null : (
        <div className="self-center">
          <Button
            variant="secondary"
            pending={more.pending}
            onClick={() => {
              more.load(
                () => listAuditLog({ ...asked, cursor }),
                (page) => {
                  setRows((all) => [...all, ...page.items]);
                  setCursor(page.nextCursor);
                },
              );
            }}
          >
            {common('loadMore')}
          </Button>
        </div>
      )}
      {open === undefined || Sheet === undefined ? null : (
        <Sheet
          row={{ ...open, actorName: who(open) }}
          companies={companies}
          screenNames={screenNames}
          closeLabel={common('close')}
          returnFocusTo={() => [buttons.get(open.id)]}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </div>
  );
}
