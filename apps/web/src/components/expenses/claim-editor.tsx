'use client';

import type { ExpenseClaimDto, MyExpensesDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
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
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { AddIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createExpenseClaim, submitExpenseClaim, updateExpenseClaim } from '../../actions/expenses';
import { EXPENSE_CATEGORIES, EXPENSE_CLAIM_MAX_LINES } from '../../screens/contract-values';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { formatDate, formatRupees, formatTime } from '../../screens/format';
import { anyOf } from '../../screens/goes-to';
import { istDate } from '../../screens/attendance';
import { istToday } from '../../screens/ist';
import { MY_CLAIMS_HREF, myClaimHref } from '../../screens/my-work';
import { moneyFromTyped } from '../../screens/typed-money';
import { useSayError } from '../../i18n/use-error-words';
import type { UploadLimitView } from '../companies/branding-dialog';
import { sendFile } from '../files/send-file';
import { useFieldFailure } from '../screens/failure';
import { FormFailure } from '../screens/form-failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useStillShown } from '../screens/use-still-shown';
import { FormPage } from '../shell/form-page';
import { ChangedSpends } from './changed-spends';
import {
  claimChanges,
  editLine,
  namesSpend,
  newLine,
  partName,
  refusedSpend,
  sameSpends,
  spendProblems,
  typedTotal,
  type Editing,
  type EditLine,
  type ExpenseCompany,
  type OfficeLines,
  type SpendProblem,
} from './claim-lines';

/** The end of the id of the box each problem is said at. */
const BOX = {
  amount: 'amount',
  spentOn: 'spent-on',
  description: 'description',
  receipt: 'receipt',
} as const satisfies Record<SpendProblem, string>;

/** The button that chooses a spend's receipt: its box is a file input nobody sees. */
const receiptButton = (lineId: string) =>
  document.querySelector<HTMLElement>(`button[aria-controls="${lineId}-${BOX.receipt}"]`);

/** A claim as its commands take it. */
type SentClaim = Omit<Editing, 'known'>;

/** One press: a new claim made, a saved one changed, or the claim sent for approval. */
type Press =
  | { step: 'create'; claim: SentClaim }
  | { step: 'update'; claim: SentClaim; seen: { lines: OfficeLines } }
  | { step: 'submit'; claim: Omit<SentClaim, 'lines'>; seen: { lines: OfficeLines } };

/**
 * The page of a claim not sent yet (docs/runs/phase7/vs-people.md point 15): a new one, a saved
 * draft or the copy of one turned down. A new claim is made on its first save, which also gives the
 * page the claim's own address, and is changed from then on. Leaving it with something unsaved asks
 * first. What is missing is said all at once, each at its own box; a claim can be saved without its
 * receipts and not be sent without them.
 *
 * Every press says which spends the page took the office to have (`seen`), so a claim changed on
 * the phone meanwhile is neither written over nor sent unread: both are shown, and the person takes
 * the one there is or presses again.
 */
export function ClaimEditor({
  editing,
  savedAt,
  copyOf,
  screen,
  companies,
  receiptLimit,
  goesTo,
}: {
  editing: Editing;
  /** When the draft was last saved; none for one not saved yet. */
  savedAt?: string;
  /** The day the claim it copies was turned down. */
  copyOf?: string;
  screen: Pick<MyExpensesDto, 'projects' | 'claimedProjects'>;
  companies: readonly ExpenseCompany[];
  receiptLimit: UploadLimitView;
  /** By company, who decides the claim once it is sent, by name. */
  goesTo: MyExpensesDto['goesTo'];
}) {
  const t = useTranslations('expenses');
  const files = useTranslations('files');
  const words = useTranslations('myWork');
  const sayError = useSayError();
  const router = useRouter();
  const stillShown = useStillShown();
  const [draft, setDraft] = useState(editing);
  const [lastSaved, setLastSaved] = useState(editing);
  const [saved, setSaved] = useState(savedAt);
  /** The spends the office has, as far as this page knows. */
  const [office, setOffice] = useState<OfficeLines>(editing.lines);
  /** The spends a new claim was first sent with, which the office may have though no answer came. */
  const firstSent = useRef<OfficeLines>(undefined);
  /** How often the office's claim took the place of the form's, whose boxes are then made anew. */
  const [taken, setTaken] = useState(0);
  /** What the last press found missing: of each spend, and of the claim when it has none. */
  const [problems, setProblems] = useState<ReadonlyMap<string, readonly SpendProblem[]>>(new Map());
  const commaWords = useCommaWords();
  const [noSpends, setNoSpends] = useState(false);
  const [uploading, setUploading] = useState(0);
  /** How often the claim went to another company, which lets go of every receipt. */
  const [moved, setMoved] = useState(0);
  const moves = useRef(0);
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
    claim: SentClaim,
    sent: ReturnType<typeof createExpenseClaim>,
  ): ReturnType<typeof createExpenseClaim> => {
    const answer = await sent;
    if (answer.ok) return answer;
    const about = refusedSpend(answer.field, claim.lines);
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
  /**
   * Makes a new claim. When its first try was kept and only the answer was lost, the claim is there
   * with those spends: it is changed from them instead.
   */
  const make = async (claim: SentClaim, key: unknown): ReturnType<typeof createExpenseClaim> => {
    const first = (firstSent.current ??= claim.lines);
    const answer = await createExpenseClaim(claim, key);
    if (answer.ok || answer.error !== 'expense_claim_lines_differ') return answer;
    setDraft((d) => ({ ...d, known: true }));
    setOffice(first);
    return updateExpenseClaim({ ...claim, seen: { lines: first } });
  };
  // One for every step, so that what is said is always of the last press.
  const { run, pending, failure } = useCommand((press: Press, key?: unknown) => {
    switch (press.step) {
      case 'create':
        return sendNamed(press.claim, make(press.claim, key));
      case 'update':
        return sendNamed(
          press.claim,
          updateExpenseClaim({ ...press.claim, seen: press.seen }, key),
        );
      case 'submit':
        return submitExpenseClaim({ ...press.claim, seen: press.seen }, key);
    }
  });
  /** Each press has a key by what it sends: the same again acts once, and another is another. */
  const send = (press: Press, onDone: (claim: ExpenseClaimDto) => void) => {
    run(press, onDone, { subject: JSON.stringify(press) });
  };
  const now = failure?.asRead?.now.lines as OfficeLines | undefined;
  const same = now === undefined ? new Set<string>() : sameSpends(office, now);
  const { seen, changed, otherFailure } = useAsRead({ lines: office }, failure, {
    lines: {
      label: t('changed.spends'),
      show: (lines) => (
        <ChangedSpends
          lines={lines}
          same={same}
          receipts={new Map(office.map((l) => [l.id, l.receiptFileId]))}
          jobName={jobName}
        />
      ),
    },
  });
  const { fieldError, formFailure } = useFieldFailure(
    otherFailure,
    draft.lines.flatMap((l) => [partName(l, 'receiptFileId'), partName(l, 'projectId')]),
  );
  const deciders = goesTo.find((g) => g.entityId === draft.entityId)?.names ?? [];
  const projects = screen.projects.filter((p) => p.entityId === draft.entityId);
  const changes = claimChanges(lastSaved, draft) + (uploading > 0 ? 1 : 0);
  const guard = useLeaveGuard(changes > 0);
  const addButton = useRef<HTMLButtonElement>(null);
  /** The spends whose receipt the person chose to replace, which show the uploader again. */
  const [replacing, setReplacing] = useState<ReadonlySet<string>>(new Set());
  const replaceLast = useRef<string>(undefined);
  useEffect(() => {
    // The button pressed has gone, so the keyboard goes to the one that chooses the photo.
    if (replaceLast.current !== undefined) receiptButton(replaceLast.current)?.focus();
    replaceLast.current = undefined;
  }, [replacing]);
  const removeButtons = useFocusTargets<string>();

  /** Takes a spend off; the keyboard goes to the next one's Remove, or to Add a spend. */
  function removeSpend(index: number) {
    // The last spend left has no Remove of its own.
    const next =
      draft.lines.length > 2 ? (draft.lines[index + 1] ?? draft.lines[index - 1]) : undefined;
    firstFocusable([
      next === undefined ? undefined : removeButtons.get(next.id),
      addButton.current,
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
    const job = [...screen.claimedProjects, ...screen.projects].find((p) => p.id === id);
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

  /** What the spend still lacks of what the last press found missing. */
  const lacks = (line: EditLine, name: SpendProblem) =>
    problems.get(line.id)?.includes(name) === true &&
    spendProblems(line, name === 'receipt').includes(name);

  /** The claim as the commands take it, or undefined after marking what is missing. */
  function checked(sending: boolean): SentClaim | undefined {
    const found = new Map(
      draft.lines.flatMap((l) => {
        const missing = spendProblems(l, sending);
        return missing.length === 0 ? [] : [[l.id, missing] as const];
      }),
    );
    const none = sending && draft.lines.length === 0;
    setProblems(found);
    setNoSpends(none);
    const [first] = found;
    if (none) addButton.current?.focus();
    if (first !== undefined) {
      const box = BOX[first[1][0] ?? 'amount'];
      const control =
        box === BOX.receipt
          ? receiptButton(first[0])
          : document.getElementById(`${first[0]}-${box}`);
      control?.focus();
    }
    if (none || first !== undefined) return undefined;
    return {
      id: draft.id,
      entityId: draft.entityId,
      lines: draft.lines.map((l) => ({
        id: l.id,
        category: l.category,
        spentOn: l.spentOn,
        amount: moneyFromTyped(l.amount) ?? '',
        description: l.description.trim(),
        receiptFileId: l.receiptFileId,
        projectId: l.projectId,
      })),
    };
  }

  /** Takes the claim the office has into the form, in place of what stands there. */
  function takeOffice() {
    // A photo still going up was for a spend as it was.
    moves.current += 1;
    setMoved(moves.current);
    setUploading(0);
    setReplacing(new Set());
    setRefused(new Map());
    setProblems(new Map());
    const lines = seen.lines.map((line) => editLine(line));
    setTaken((n) => n + 1);
    setDraft((d) => ({ ...d, lines }));
    setLastSaved((last) => ({ ...last, lines }));
    setOffice(seen.lines);
    const at = failure?.asRead?.at;
    if (at != null) setSaved(at);
    // The button pressed goes with the notice.
    addButton.current?.focus();
    toast.success(t('changed.applied'));
  }

  function save(andSubmit: boolean) {
    if (pending) return;
    const input = checked(andSubmit);
    if (input === undefined) return;
    const done = (claim: ExpenseClaimDto) => {
      // Saved, so the next save changes the claim: sent again as new it would answer as it stands.
      // The page takes the claim's address too, so that opened again it shows the claim.
      setDraft((d) => ({ ...d, known: true }));
      setLastSaved(draft);
      setOffice(input.lines);
      setSaved(claim.updatedAt);
      if (!stillShown()) {
        // Where the person goes was read before the claim was saved.
        router.refresh();
      } else if (!draft.known) {
        window.history.replaceState(null, '', myClaimHref(claim.id));
      }
      if (!andSubmit) {
        toast.success(t('savedDraft'));
        return;
      }
      send(
        {
          step: 'submit',
          claim: { id: claim.id, entityId: claim.entityId },
          seen: { lines: input.lines },
        },
        () => {
          toast.success(t('sent'));
          if (stillShown()) router.push(MY_CLAIMS_HREF);
          router.refresh();
        },
      );
    };
    send(
      draft.known ? { step: 'update', claim: input, seen } : { step: 'create', claim: input },
      done,
    );
  }

  function uploadFor(lineId: string) {
    const since = moved;
    return async (file: File, controls: UploadControls): Promise<UploadResult> => {
      change(lineId, { receiptFileId: null });
      // The uploader says itself how this one stands, so it stays once the claim is saved.
      setReplacing((all) => new Set(all).add(lineId));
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
            error: sayError,
          },
          (fileId) => {
            recorded = fileId;
          },
        );
        return result;
      } finally {
        const kept = !controls.signal.aborted && result !== undefined && result.status !== 'failed';
        // One still on its way when the claim went to another company belongs to the first.
        if (moves.current === since) {
          if (kept && recorded !== undefined) change(lineId, { receiptFileId: recorded });
          setUploading((n) => n - 1);
        }
      }
    };
  }

  const missing = draft.lines.reduce(
    (n, l) => n + (problems.get(l.id)?.filter((name) => lacks(l, name)).length ?? 0),
    0,
  );
  const today = istToday(new Date());

  return (
    <FormPage
      title={draft.known ? t('draftTitle') : t(copyOf === undefined ? 'newTitle' : 'copyTitle')}
      back={{ href: MY_CLAIMS_HREF, label: words('yourClaims') }}
      description={
        saved !== undefined
          ? istDate(saved) === today
            ? t('savedAt', { time: formatTime(saved) })
            : t('savedOn', { day: formatDate(istDate(saved)) })
          : copyOf === undefined
            ? t('newIntro')
            : t('copyIntro', { day: formatDate(copyOf) })
      }
      changes={changes}
      note={deciders.length === 0 ? t('goesToNobody') : t('goesTo', { names: anyOf(deciders) })}
      cancel={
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
      }
      save={
        <Button
          pending={pending}
          disabled={uploading > 0}
          onClick={() => {
            save(true);
          }}
        >
          {t('send')}
        </Button>
      }
    >
      {companies.length > 1 && !draft.known && copyOf === undefined ? (
        <RadioField
          legend={t('company')}
          name="company"
          look="chips"
          value={String(draft.entityId)}
          onValueChange={(value) => {
            // A receipt and a job belong to one company, so they do not go along to another.
            moves.current += 1;
            setMoved(moves.current);
            setUploading(0);
            setDraft((d) => ({
              ...d,
              entityId: Number(value),
              lines: d.lines.map((l) => ({ ...l, projectId: null, receiptFileId: null })),
            }));
          }}
          options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
        />
      ) : null}
      {draft.lines.length === 0 ? <p className="text-text-muted">{t('noSpends')}</p> : null}
      {draft.lines.map((line, index) => {
        const receiptError =
          fieldError(partName(line, 'receiptFileId')) ??
          (lacks(line, 'receipt') ? t('problems.receipt') : undefined);
        return (
          <fieldset
            key={`${line.id}/${String(taken)}`}
            className="border-border flex min-w-0 flex-col gap-4 rounded-xl border p-4"
          >
            <legend className="px-1 font-medium">{t('spendHeading', { number: index + 1 })}</legend>
            <RadioField
              legend={t('category')}
              name={`${line.id}-category`}
              look="chips"
              value={line.category}
              onValueChange={(category) => {
                change(line.id, { category });
              }}
              options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id={`${line.id}-amount`}
                label={t('amount')}
                helper={t('amountHelper')}
                error={
                  lacks(line, 'amount')
                    ? (commaWords(line.amount) ?? t('problems.amount'))
                    : undefined
                }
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
                id={`${line.id}-spent-on`}
                label={t('spentOn')}
                helper={t('spentOnHelper')}
                error={lacks(line, 'spentOn') ? t('problems.spentOn') : undefined}
              >
                <DateInput
                  defaultValue={line.spentOn}
                  onValueChange={(iso) => {
                    change(line.id, { spentOn: iso ?? '' });
                  }}
                />
              </Field>
            </div>
            <Field
              id={`${line.id}-description`}
              label={t('description')}
              error={lacks(line, 'description') ? t('problems.description') : undefined}
            >
              <Input
                maxLength={200}
                value={line.description}
                onChange={(e) => {
                  change(line.id, { description: e.currentTarget.value });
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
                {line.projectId === null || projects.some((p) => p.id === line.projectId) ? null : (
                  <option value={line.projectId}>{jobName(line.projectId)}</option>
                )}
              </Select>
            </Field>
            {receiptOnFile(line) && !replacing.has(line.id) ? (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-success flex min-w-0 items-center gap-1.5 font-medium">
                  <CircleCheck aria-hidden className="size-4 shrink-0" />
                  {t('receiptOnFile')}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('replaceReceiptLabel', { number: index + 1 })}
                  onClick={() => {
                    replaceLast.current = line.id;
                    setReplacing((all) => new Set(all).add(line.id));
                  }}
                >
                  {t('replaceReceipt')}
                </Button>
              </div>
            ) : (
              <Uploader
                // Afresh once its file is refused, or is let go as the claim goes to another
                // company, so it no longer says that the receipt was added.
                key={`${String(moved)}/${String(refused.get(line.id)?.times ?? 0)}`}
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
            )}
            <div className={draft.lines.length > 1 ? undefined : 'hidden'}>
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
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Button
          ref={addButton}
          variant="secondary"
          disabled={draft.lines.length >= EXPENSE_CLAIM_MAX_LINES}
          onClick={() => {
            setNoSpends(false);
            setDraft((d) => ({ ...d, lines: [...d.lines, newLine()] }));
          }}
        >
          <AddIcon aria-hidden />
          {t('addSpend')}
        </Button>
        <p className="flex gap-4 font-semibold">
          <span>{t('total', { count: draft.lines.length })}</span>
          <span className="tabular-nums">{formatRupees(typedTotal(draft.lines))}</span>
        </p>
      </div>
      <p role="status" className="text-danger empty:hidden">
        {noSpends
          ? t('problems.spends')
          : missing > 0
            ? t('problems.count', { count: missing })
            : null}
      </p>
      {changed === undefined ? null : (
        <ChangedFacts
          {...changed}
          detail={
            <>
              {changed.detail} {t('changed.detail')}
            </>
          }
          openAgain={{ label: t('changed.apply'), onPress: takeOffice }}
        />
      )}
      {/* One about a spend stands at that spend, and goes with the receipt or job it is about. */}
      <FormFailure failure={namesSpend(formFailure?.field) ? undefined : formFailure} />
      {guard.question}
    </FormPage>
  );
}
