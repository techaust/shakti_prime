'use client';

import type { ExpenseClaimDto, MyExpensesDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  firstFocusable,
  StatusBadge,
  useFocusTargets,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { getMyExpenses } from '../../actions/expenses';
import { clientId } from '../../screens/client-id';
import { formatDate, formatRupees } from '../../screens/format';
import type { UploadLimitView } from '../companies/branding-dialog';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { claimHolding, editLine, newLine, type Editing, type ExpenseCompany } from './claim-lines';
import { ClaimProgress, STATE_TONE } from './claim-text';

// The form and a sent claim's view load when a claim is first opened.
const ClaimEditor = dynamic(() => import('./claim-editor').then((m) => m.ClaimEditor));
const ClaimView = dynamic(() => import('./claim-view').then((m) => m.ClaimView));

/**
 * My expenses (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): an office person's own
 * claims with each one's status; a claim started, changed while it is a draft (each spend with its
 * category, day, amount, job or office spending and its receipt), and sent for approval, which
 * the office refuses until every spend has its receipt. A claim already sent opens to be read, and
 * one turned down can be copied into a new claim with its receipts, which it no longer holds
 * (`app.expense_receipts_release()`), until one of the person's claims holds them again, which is
 * then shown in place of the copy; the copy is a claim like any other, saved by the same
 * commands. Each view takes the keyboard's place as it opens and gives it back to what opened it.
 */
export function MyExpensesScreen({
  initial,
  companies,
  receiptLimit,
}: {
  initial: MyExpensesDto;
  companies: readonly ExpenseCompany[];
  receiptLimit: UploadLimitView;
}) {
  const t = useTranslations('expenses');
  const [screen, setScreen] = useState(initial);
  const [editing, setEditing] = useState<Editing | undefined>();
  const [reading, setReading] = useState<string | undefined>();
  const { load, failure } = useQuery<MyExpensesDto>();
  const several = screen.companies.length > 1;
  const companyName = (id: number) => companies.find((c) => c.id === id)?.name ?? '';

  // What opened the claim on the screen: a claim's Open button, or New claim.
  const openButtons = useFocusTargets<string>();
  const newButton = useRef<HTMLButtonElement>(null);
  const openedFrom = useRef<string | undefined>(undefined);
  const claimOpen = editing !== undefined || reading !== undefined;
  useEffect(() => {
    if (claimOpen || openedFrom.current === undefined) return;
    firstFocusable([openButtons.get(openedFrom.current), newButton.current])?.focus();
    openedFrom.current = undefined;
  }, [claimOpen, openButtons]);

  function reload() {
    load(getMyExpenses, setScreen);
  }

  function open(claim: ExpenseClaimDto) {
    openedFrom.current = claim.id;
    if (claim.state !== 'draft') {
      setReading(claim.id);
      return;
    }
    setEditing({
      id: claim.id,
      entityId: claim.entityId,
      known: true,
      lines: claim.lines.map((l) => editLine(l, l.id)),
    });
  }

  /** A new claim, not saved yet, with the spends and receipts of one turned down. */
  function copy(claim: ExpenseClaimDto) {
    setReading(undefined);
    setEditing({
      id: clientId(),
      entityId: claim.entityId,
      known: false,
      lines: claim.lines.map((l) => editLine(l, clientId())),
    });
  }

  const progressOf = new Map(screen.progress.map((p) => [p.claimId, p]));
  const columns: DataGridColumn<ExpenseClaimDto>[] = [
    {
      id: 'started',
      header: t('columns.started'),
      primary: true,
      cell: (c) => formatDate(c.createdAt),
    },
    ...(several
      ? [
          {
            id: 'company',
            header: t('columns.company'),
            cell: (c: ExpenseClaimDto) => companyName(c.entityId),
          },
        ]
      : []),
    {
      id: 'spends',
      header: t('columns.spends'),
      numeric: true,
      cell: (c) => String(c.lines.length),
    },
    { id: 'total', header: t('columns.total'), numeric: true, cell: (c) => formatRupees(c.total) },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (c) => <StatusBadge tone={STATE_TONE[c.state]}>{t(`states.${c.state}`)}</StatusBadge>,
    },
    // FN5 (docs/03-roadmap-appendix/phase5.md §8.1): each step's day, and a rejection's reason.
    {
      id: 'progress',
      header: t('progress.column'),
      cell: (c) => <ClaimProgress progress={progressOf.get(c.id)} />,
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (c) => (
        <Button
          ref={openButtons.ref(c.id)}
          variant="ghost"
          size="sm"
          aria-label={t('openLabel', { day: formatDate(c.createdAt) })}
          onClick={() => {
            open(c);
          }}
        >
          {t('open')}
        </Button>
      ),
    },
  ];

  const company = screen.companies[0];
  const read = reading === undefined ? undefined : screen.claims.find((c) => c.id === reading);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <FailureMessage failure={failure} />
      {editing !== undefined ? (
        <ClaimEditor
          key={editing.id}
          editing={editing}
          screen={screen}
          companies={companies}
          receiptLimit={receiptLimit}
          onSaved={(next) => {
            // An answer that comes late, after the person left and opened another claim, changes
            // only the claim it is about.
            setEditing((now) => (now?.id === editing.id ? next : now));
            reload();
          }}
          onClose={() => {
            setEditing(undefined);
            reload();
          }}
        />
      ) : read !== undefined ? (
        <ClaimView
          key={read.id}
          claim={read}
          progress={progressOf.get(read.id)}
          company={several ? companyName(read.entityId) : undefined}
          jobs={screen.claimedProjects}
          copiedTo={claimHolding(read, screen.claims)}
          onOpenCopy={(held) => {
            setReading(undefined);
            open(held);
          }}
          onCopy={() => {
            copy(read);
          }}
          onClose={() => {
            setReading(undefined);
          }}
        />
      ) : (
        <section className="flex flex-col gap-3" aria-labelledby="expenses-mine">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="expenses-mine" className="text-lg font-semibold">
              {t('mineTitle')}
            </h2>
            {company === undefined ? null : (
              <Button
                ref={newButton}
                onClick={() => {
                  openedFrom.current = 'new';
                  setEditing({
                    id: clientId(),
                    entityId: company,
                    known: false,
                    lines: [newLine()],
                  });
                }}
              >
                {t('newClaim')}
              </Button>
            )}
          </div>
          {company === undefined ? <EmptyState message={t('notOnStaff')} /> : null}
          <DataGrid
            caption={t('mineCaption')}
            columns={columns}
            rows={screen.claims}
            rowKey={(c) => c.id}
            empty={<EmptyState message={t('noClaims')} />}
          />
        </section>
      )}
    </div>
  );
}
