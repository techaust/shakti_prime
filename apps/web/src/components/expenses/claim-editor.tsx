'use client';

import type { ExpenseCategory, ExpenseClaimDto, MyExpensesDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
  EmptyState,
  Field,
  firstFocusable,
  Input,
  Select,
  toast,
  Uploader,
  useFocusTargets,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createExpenseClaim, submitExpenseClaim, updateExpenseClaim } from '../../actions/expenses';
import { EXPENSE_CATEGORIES, EXPENSE_CLAIM_MAX_LINES } from '../../screens/contract-values';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { moneyFromTyped } from '../../screens/format';
import type { UploadLimitView } from '../companies/branding-dialog';
import { sendFile } from '../files/send-file';
import { ConfirmDialog } from '../screens/confirm-dialog';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useLeaveGuard } from '../screens/leave-guard';
import { useCommand } from '../screens/use-command';
import {
  claimChanged,
  namesSpend,
  newLine,
  partName,
  refusedSpend,
  type Editing,
  type EditLine,
  type ExpenseCompany,
} from './claim-lines';

type LineProblem = 'amount' | 'description' | 'spentOn';

/** A claim as its commands take it. */
type SentClaim = Omit<Editing, 'known'>;

/**
 * The form of a claim not sent yet (My expenses): a new one, a saved draft or the copy of one
 * turned down. A new claim or copy is made on its first save and changed from then on. Leaving it
 * with something unsaved asks first, by its own button, a link of the app or the browser's Back.
 * That question comes with the form, never fetched when it is asked: with no signal it could not
 * arrive, and the claim would be lost to the error page.
 */
export function ClaimEditor({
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
  const router = useRouter();
  const [draft, setDraft] = useState(editing);
  const [lastSaved, setLastSaved] = useState(editing);
  const [problems, setProblems] = useState<ReadonlyMap<string, LineProblem>>(new Map());
  const [uploading, setUploading] = useState(0);
  /** The receipt each spend was last refused with, and how often one was. */
  const [refused, setRefused] = useState<
    ReadonlyMap<string, { receipt: string | null; times: number }>
  >(new Map());
  /** The spends as the form holds them when a refusal comes back. */
  const spends = useRef(draft.lines);
  useEffect(() => {
    spends.current = draft.lines;
  }, [draft.lines]);
  /**
   * Sends the claim; a refusal comes back naming its spend, not the place it had when sent. When
   * that spend, or the receipt or job it was refused for, has left the form meanwhile, the answer
   * stays as it is: it names nothing the form shows, so its sentence stands under the form.
   */
  const sendNamed = async (
    send: typeof createExpenseClaim,
    claim: SentClaim,
    idempotencyKey: unknown,
  ) => {
    const answer = await send(claim, idempotencyKey);
    const about = answer.ok ? undefined : refusedSpend(answer.field, claim.lines);
    if (about === undefined) return answer;
    const { line, part } = about;
    const name = partName(line, part);
    if (!spends.current.some((l) => partName(l, part) === name)) return answer;
    if (part === 'receiptFileId') {
      setRefused((all) =>
        new Map(all).set(line.id, {
          receipt: line.receiptFileId,
          times: (all.get(line.id)?.times ?? 0) + 1,
        }),
      );
    }
    return { ...answer, field: name };
  };
  const create = useCommand((claim: SentClaim, key?: unknown) =>
    sendNamed(createExpenseClaim, claim, key),
  );
  const update = useCommand((claim: SentClaim, key?: unknown) =>
    sendNamed(updateExpenseClaim, claim, key),
  );
  const submit = useCommand(submitExpenseClaim);
  const pending = create.pending || update.pending || submit.pending;
  const failure = create.failure ?? update.failure ?? submit.failure;
  const { fieldError, formFailure } = useFieldFailure(
    failure,
    draft.lines.flatMap((l) => [partName(l, 'receiptFileId'), partName(l, 'projectId')]),
  );
  const projects = screen.projects.filter((p) => p.entityId === draft.entityId);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const unsaved = uploading > 0 || claimChanged(lastSaved, draft);
  /** The question before leaving: for the page of `href`, or back to the person's claims. */
  const [leaving, setLeaving] = useState<{ href: string | undefined } | undefined>();
  useLeaveGuard(unsaved, (href) => {
    setLeaving({ href });
  });
  const backButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const removeButtons = useFocusTargets<string>();

  /** Takes a spend off; the keyboard goes to the next one's Remove, or to Add a spend. */
  function removeSpend(index: number) {
    const next = draft.lines[index + 1] ?? draft.lines[index - 1];
    firstFocusable([
      next === undefined ? undefined : removeButtons.get(next.id),
      addButton.current,
      heading.current,
    ])?.focus();
    const id = draft.lines[index]?.id;
    setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.id !== id) }));
  }

  /**
   * Whether the spend's receipt is the one it opened with, or was saved with the claim. One the
   * claim was refused for is neither.
   */
  const receiptOnFile = (line: EditLine) =>
    line.receiptFileId !== null &&
    refused.get(line.id)?.receipt !== line.receiptFileId &&
    (draft.known ||
      editing.lines.some((l) => l.id === line.id && l.receiptFileId === line.receiptFileId));

  function jobName(id: string): string {
    const job = screen.claimedProjects.find((p) => p.id === id);
    return job === undefined ? t('aJob') : t('job', { number: job.projectNo });
  }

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
  function checked(): SentClaim | undefined {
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
      // Saved, so the next save changes the claim: sent again as new it would answer as it stands.
      setDraft((d) => ({ ...d, known: true }));
      setLastSaved(draft);
      if (!andSubmit) {
        toast.success(t('savedDraft'));
        onSaved({ ...draft, known: true });
        return;
      }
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
      <h2
        id="expenses-claim"
        ref={heading}
        tabIndex={-1}
        className="text-lg font-semibold outline-none"
      >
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
        const receiptError = fieldError(partName(line, 'receiptFileId'));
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
              <Field
                id={`${line.id}-for`}
                label={t('for')}
                error={fieldError(partName(line, 'projectId'))}
              >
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
                  {/* A job no longer open to new spends still shows on the spend that names it. */}
                  {line.projectId === null ||
                  projects.some((p) => p.id === line.projectId) ? null : (
                    <option value={line.projectId}>{jobName(line.projectId)}</option>
                  )}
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
            {receiptOnFile(line) ? (
              <p className="text-text-muted text-sm">{t('receiptOnFile')}</p>
            ) : null}
            <Uploader
              // Afresh once its file is refused, so it no longer says that the receipt was added.
              key={refused.get(line.id)?.times ?? 0}
              id={`${line.id}-receipt`}
              label={t('receipt')}
              hint={
                <>
                  {receiptError === undefined ? null : (
                    <span
                      id={`${line.id}-receipt-error`}
                      className="text-danger flex items-start gap-1.5"
                    >
                      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {receiptError}
                    </span>
                  )}
                  {`${t('receiptHelper')} ${files('uploader.limits', { types, size: sizeText })}`}
                </>
              }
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
                ref={removeButtons.ref(line.id)}
                variant="ghost"
                size="sm"
                aria-label={t('removeSpendLabel', { number: index + 1 })}
                onClick={() => {
                  removeSpend(index);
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
          ref={addButton}
          variant="secondary"
          disabled={draft.lines.length >= EXPENSE_CLAIM_MAX_LINES}
          onClick={() => {
            setDraft((d) => ({ ...d, lines: [...d.lines, newLine()] }));
          }}
        >
          {t('addSpend')}
        </Button>
      </div>
      {/* One about a spend stands at that spend, and goes with the receipt or job it is about. */}
      <FailureMessage failure={namesSpend(formFailure?.field) ? undefined : formFailure} />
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
        <Button
          ref={backButton}
          variant="ghost"
          onClick={() => {
            if (unsaved) setLeaving({ href: undefined });
            else onClose();
          }}
        >
          {t('backToList')}
        </Button>
      </div>
      {leaving === undefined ? null : (
        <ConfirmDialog
          title={t('leaveDialog.title')}
          submitLabel={t('leaveDialog.submit')}
          cancelLabel={t('leaveDialog.keep')}
          closeLabel={t('leaveDialog.close')}
          danger
          returnFocusTo={() => [backButton.current]}
          onConfirm={() => {
            setLeaving(undefined);
            // The page replaces the entry the guard holds in the history.
            if (leaving.href === undefined) onClose();
            else router.replace(leaving.href);
          }}
          onClose={() => {
            setLeaving(undefined);
          }}
        >
          {t('leaveDialog.intro')}
        </ConfirmDialog>
      )}
    </section>
  );
}
