'use client';

import type {
  ExpenseCategory,
  ExpenseClaimDto,
  ExpenseClaimProgressDto,
  ExpenseClaimState,
  MyExpensesDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  DateInput,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  Uploader,
  type DataGridColumn,
  type StatusTone,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  createExpenseClaim,
  getMyExpenses,
  submitExpenseClaim,
  updateExpenseClaim,
} from '../../actions/expenses';
import { EXPENSE_CATEGORIES, EXPENSE_CLAIM_MAX_LINES } from '../../screens/contract-values';
import { clientId } from '../../screens/client-id';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { formatDate, formatRupees, moneyFromTyped } from '../../screens/format';
import type { UploadLimitView } from '../companies/branding-dialog';
import { sendFile } from '../files/send-file';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

export interface ExpenseCompany {
  id: number;
  name: string;
}

const STATE_TONE: Readonly<Record<ExpenseClaimState, StatusTone>> = {
  draft: 'neutral',
  submitted: 'warning',
  manager_approved: 'info',
  approved: 'success',
  rejected: 'danger',
  reimbursed: 'success',
};

interface EditLine {
  id: string;
  category: ExpenseCategory;
  spentOn: string;
  amount: string;
  description: string;
  projectId: string | null;
  receiptFileId: string | null;
}

interface Editing {
  id: string;
  entityId: number;
  /** Whether the claim is saved already, so the next save changes it. */
  known: boolean;
  lines: EditLine[];
}

type LineProblem = 'amount' | 'description' | 'spentOn';

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

const newLine = (): EditLine => ({
  id: clientId(),
  category: 'travel',
  spentOn: today(),
  amount: '',
  description: '',
  projectId: null,
  receiptFileId: null,
});

/**
 * My expenses (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): an office person's own
 * claims with each one's status; a claim started, changed while it is a draft (each spend with its
 * category, day, amount, job or office spending and its receipt), and sent for approval, which
 * the office refuses until every spend has its receipt. Approval is Phase 5's.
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
  const { load, failure } = useQuery<MyExpensesDto>();
  const several = screen.companies.length > 1;
  const companyName = (id: number) => companies.find((c) => c.id === id)?.name ?? '';

  function reload() {
    load(getMyExpenses, setScreen);
  }

  function open(claim: ExpenseClaimDto) {
    setEditing({
      id: claim.id,
      entityId: claim.entityId,
      known: true,
      lines: claim.lines.map((l) => ({
        id: l.id,
        category: l.category,
        spentOn: l.spentOn,
        amount: l.amount,
        description: l.description,
        projectId: l.projectId,
        receiptFileId: l.receiptFileId,
      })),
    });
  }

  const progressOf = new Map(screen.progress.map((p) => [p.claimId, p]));
  const columns: DataGridColumn<ExpenseClaimDto>[] = [
    {
      id: 'started',
      header: t('columns.started'),
      primary: true,
      cell: (c) => formatDate(c.createdAt.slice(0, 10)),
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
      cell: (c) =>
        c.state === 'draft' ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('openLabel', { day: formatDate(c.createdAt.slice(0, 10)) })}
            onClick={() => {
              open(c);
            }}
          >
            {t('open')}
          </Button>
        ) : null,
    },
  ];

  const company = screen.companies[0];
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <FailureMessage failure={failure} />
      {editing === undefined ? (
        <section className="flex flex-col gap-3" aria-labelledby="expenses-mine">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="expenses-mine" className="text-lg font-semibold">
              {t('mineTitle')}
            </h2>
            {company === undefined ? null : (
              <Button
                onClick={() => {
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
      ) : (
        <ClaimEditor
          key={editing.id}
          editing={editing}
          screen={screen}
          companies={companies}
          receiptLimit={receiptLimit}
          onSaved={(next) => {
            setEditing(next);
            reload();
          }}
          onClose={() => {
            setEditing(undefined);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** FN5: a claim's steps past its draft, each with its day, and a rejection with its reason. */
function ClaimProgress({ progress }: { progress: ExpenseClaimProgressDto | undefined }) {
  const t = useTranslations('expenses.progress');
  if (progress === undefined) return null;
  const steps = [
    progress.managerApprovedAt === null
      ? null
      : t('managerApproved', { date: formatDate(progress.managerApprovedAt) }),
    progress.approvedAt === null ? null : t('approved', { date: formatDate(progress.approvedAt) }),
    progress.rejectedAt === null
      ? null
      : t('rejected', {
          date: formatDate(progress.rejectedAt),
          reason: progress.rejectionReason ?? '',
        }),
    progress.reimbursedAt === null
      ? null
      : t('reimbursed', { date: formatDate(progress.reimbursedAt) }),
  ].filter((step): step is string => step !== null);
  if (steps.length === 0) return null;
  return (
    <ul className="flex flex-col text-sm">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ul>
  );
}

function ClaimEditor({
  editing,
  screen,
  companies,
  receiptLimit,
  onSaved,
  onClose,
}: {
  editing: Editing;
  screen: MyExpensesDto;
  companies: readonly ExpenseCompany[];
  receiptLimit: UploadLimitView;
  onSaved: (next: Editing | undefined) => void;
  onClose: () => void;
}) {
  const t = useTranslations('expenses');
  const files = useTranslations('files');
  const errors = useTranslations('errors');
  const [draft, setDraft] = useState(editing);
  const [problems, setProblems] = useState<ReadonlyMap<string, LineProblem>>(new Map());
  const [uploading, setUploading] = useState(0);
  const create = useCommand(createExpenseClaim);
  const update = useCommand(updateExpenseClaim);
  const submit = useCommand(submitExpenseClaim);
  const pending = create.pending || update.pending || submit.pending;
  const projects = screen.projects.filter((p) => p.entityId === draft.entityId);

  const types = new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(
    receiptLimit.contentTypes.flatMap((type) => {
      const key = fileTypeKey(type);
      return key === undefined ? [] : [files(`shortTypes.${key}`)];
    }),
  );
  const size = sizeParts(receiptLimit.maxBytes);
  const sizeText = files(`size.${size.unit}`, { value: size.value });

  function change(id: string, patch: Partial<EditLine>) {
    setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  }

  /** The claim as the commands take it, or undefined after marking what is missing. */
  function checked() {
    const found = new Map<string, LineProblem>();
    const lines = draft.lines.map((l) => {
      const amount = moneyFromTyped(l.amount);
      if (amount === undefined || /^0+\.00$/.test(amount)) found.set(l.id, 'amount');
      else if (l.description.trim().length < 2) found.set(l.id, 'description');
      else if (l.spentOn === '') found.set(l.id, 'spentOn');
      return {
        id: l.id,
        category: l.category,
        spentOn: l.spentOn,
        amount: amount ?? '',
        description: l.description.trim(),
        receiptFileId: l.receiptFileId,
        projectId: l.projectId,
      };
    });
    setProblems(found);
    return found.size === 0 ? { id: draft.id, entityId: draft.entityId, lines } : undefined;
  }

  function save(andSubmit: boolean) {
    if (pending) return;
    const input = checked();
    if (input === undefined) return;
    const saved = (claim: ExpenseClaimDto) => {
      const next: Editing = { ...draft, known: true };
      if (!andSubmit) {
        toast.success(t('savedDraft'));
        onSaved(next);
        return;
      }
      setDraft(next);
      submit.run({ id: claim.id, entityId: claim.entityId }, () => {
        toast.success(t('sent'));
        onSaved(undefined);
      });
    };
    if (draft.known) update.run(input, saved);
    else create.run(input, saved);
  }

  function uploadFor(lineId: string) {
    return async (file: File, controls: UploadControls): Promise<UploadResult> => {
      change(lineId, { receiptFileId: null });
      setUploading((n) => n + 1);
      let recorded: string | undefined;
      let result: UploadResult | undefined;
      try {
        result = await sendFile(
          file,
          { entityId: draft.entityId, purpose: 'expense_receipt' },
          controls,
          {
            checking: files('uploader.checking'),
            checkingLong: t('receiptChecking'),
            ready: t('receiptReady'),
            failed: files('uploader.failed'),
            error: (key) => errors(key),
          },
          (fileId) => {
            recorded = fileId;
          },
        );
        return result;
      } finally {
        const kept = !controls.signal.aborted && result !== undefined && result.status !== 'failed';
        if (kept && recorded !== undefined) change(lineId, { receiptFileId: recorded });
        setUploading((n) => n - 1);
      }
    };
  }

  const problemText: Record<LineProblem, string> = {
    amount: t('problems.amount'),
    description: t('problems.description'),
    spentOn: t('problems.spentOn'),
  };

  return (
    <section className="flex max-w-3xl flex-col gap-6" aria-labelledby="expenses-claim">
      <h2 id="expenses-claim" className="text-lg font-semibold">
        {draft.known ? t('draftTitle') : t('newTitle')}
      </h2>
      {screen.companies.length > 1 && !draft.known ? (
        <Field id="claim-company" label={t('company')}>
          <Select
            value={String(draft.entityId)}
            onChange={(e) => {
              const entityId = Number(e.currentTarget.value);
              setDraft((d) => ({
                ...d,
                entityId,
                lines: d.lines.map((l) => ({ ...l, projectId: null, receiptFileId: null })),
              }));
            }}
          >
            {screen.companies.map((id) => (
              <option key={id} value={id}>
                {companies.find((c) => c.id === id)?.name ?? ''}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {draft.lines.length === 0 ? <EmptyState message={t('noSpends')} /> : null}
      {draft.lines.map((line, index) => {
        const problem = problems.get(line.id);
        return (
          <fieldset
            key={line.id}
            className="border-border flex flex-col gap-4 rounded-lg border p-4"
          >
            <legend className="px-1 font-medium">{t('spendHeading', { number: index + 1 })}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={`${line.id}-category`} label={t('category')}>
                <Select
                  value={line.category}
                  onChange={(e) => {
                    change(line.id, { category: e.currentTarget.value as ExpenseCategory });
                  }}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id={`${line.id}-spent-on`}
                label={t('spentOn')}
                error={problem === 'spentOn' ? problemText.spentOn : undefined}
              >
                <DateInput
                  defaultValue={line.spentOn}
                  onValueChange={(iso) => {
                    change(line.id, { spentOn: iso ?? '' });
                  }}
                />
              </Field>
              <Field
                id={`${line.id}-amount`}
                label={t('amount')}
                helper={t('amountHelper')}
                error={problem === 'amount' ? problemText.amount : undefined}
              >
                <Input
                  inputMode="decimal"
                  value={line.amount}
                  onChange={(e) => {
                    change(line.id, { amount: e.currentTarget.value });
                  }}
                />
              </Field>
              <Field id={`${line.id}-for`} label={t('for')}>
                <Select
                  value={line.projectId ?? ''}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    change(line.id, { projectId: value === '' ? null : value });
                  }}
                >
                  <option value="">{t('overhead')}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {t('job', { number: p.projectNo })}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              id={`${line.id}-description`}
              label={t('description')}
              error={problem === 'description' ? problemText.description : undefined}
            >
              <Input
                maxLength={200}
                value={line.description}
                onChange={(e) => {
                  change(line.id, { description: e.currentTarget.value });
                }}
              />
            </Field>
            {line.receiptFileId !== null && draft.known ? (
              <p className="text-text-muted text-sm">{t('receiptOnFile')}</p>
            ) : null}
            <Uploader
              id={`${line.id}-receipt`}
              label={t('receipt')}
              hint={`${t('receiptHelper')} ${files('uploader.limits', { types, size: sizeText })}`}
              accept={receiptLimit.contentTypes}
              maxBytes={receiptLimit.maxBytes}
              text={{
                choose: files('uploader.choose'),
                drop: files('uploader.drop'),
                cancel: files('uploader.cancel'),
                retry: files('uploader.retry'),
                started: files('uploader.started'),
                halfway: files('uploader.halfway'),
                cancelled: files('uploader.cancelled'),
                failed: files('uploader.failed'),
                wrongType: files('uploader.wrongType', { types }),
                tooLarge: files('uploader.tooLarge', { size: sizeText }),
                empty: files('uploader.empty'),
              }}
              upload={uploadFor(line.id)}
            />
            <div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('removeSpendLabel', { number: index + 1 })}
                onClick={() => {
                  setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.id !== line.id) }));
                }}
              >
                {t('removeSpend')}
              </Button>
            </div>
          </fieldset>
        );
      })}
      <div>
        <Button
          variant="secondary"
          disabled={draft.lines.length >= EXPENSE_CLAIM_MAX_LINES}
          onClick={() => {
            setDraft((d) => ({ ...d, lines: [...d.lines, newLine()] }));
          }}
        >
          {t('addSpend')}
        </Button>
      </div>
      <FailureMessage failure={create.failure ?? update.failure ?? submit.failure} />
      <div className="flex flex-wrap gap-3">
        <Button
          pending={pending}
          disabled={uploading > 0}
          onClick={() => {
            save(true);
          }}
        >
          {t('send')}
        </Button>
        <Button
          variant="secondary"
          pending={pending}
          disabled={uploading > 0}
          onClick={() => {
            save(false);
          }}
        >
          {t('saveDraft')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t('backToList')}
        </Button>
      </div>
    </section>
  );
}
