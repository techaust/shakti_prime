'use client';

import type {
  MilestoneDueRule,
  MilestoneLoanGate,
  MilestoneStep,
  Segment,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { publishPaymentTerms } from '../../actions/finance';
import type { PageCompany } from '../../screens/company-page';
import {
  MILESTONE_DUE_DAYS_MAX,
  MILESTONE_DUE_RULES,
  MILESTONE_LABEL_MAX,
  MILESTONE_LABEL_MIN,
  MILESTONE_LOAN_GATES,
  MILESTONE_STEPS_MAX,
} from '../../screens/contract-values';
import { percentTotal, stepKeys, twoDecimals } from '../../screens/finance';
import { useErrorWords } from '../../i18n/use-error-words';
import { FailureMessage } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

/** One payment as the form holds it, typed values kept as text until it is sent. */
interface Row {
  id: number;
  label: string;
  kind: 'percent' | 'amount';
  value: string;
  dueRule: MilestoneDueRule;
  dueDays: string;
  loanGate: MilestoneLoanGate;
}

function rowsOf(steps: readonly MilestoneStep[]): Row[] {
  return steps.map((step, index) => ({
    id: index,
    label: step.label,
    kind: step.percent === null ? 'amount' : 'percent',
    value: step.percent ?? step.amount ?? '',
    dueRule: step.dueRule,
    dueDays: step.dueDays === null ? '' : String(step.dueDays),
    loanGate: step.loanGate,
  }));
}

/** What is wrong with the payments together, and so may be right once one is added or removed. */
const OF_ALL: ReadonlySet<string> = new Set(['payment_shares_not_whole', 'last_payment_not_share']);

/** The boxes of a payment that can be wrong, and the sentence each then shows. */
type Box = 'label' | 'kind' | 'value' | 'days';
type Problems = ReadonlyMap<string, string>;
/** The box's own name in the form: its control is `step-<this>`. */
const at = (id: number, box: Box) => `${String(id)}-${box}`;

/** The boxes a change of a payment may put right: what is wrong with a figure depends on its kind. */
const MENDS: Partial<Record<keyof Row, readonly Box[]>> = {
  label: ['label'],
  kind: ['kind', 'value'],
  value: ['value'],
  dueRule: ['days'],
  dueDays: ['days'],
};

/**
 * What is wrong with the payments as they were typed, by box, in the words the server would use
 * (`MilestoneStepsSchema`): so each wrong box says so itself, whichever of the two finds it.
 */
export function wrongTerms(rows: readonly Row[]): Problems {
  const wrong = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const label = row.label.trim().length;
    if (label < MILESTONE_LABEL_MIN || label > MILESTONE_LABEL_MAX) {
      wrong.set(at(row.id, 'label'), 'payment_name_invalid');
    }
    const figure = Number(twoDecimals(row.value) ?? '0');
    if (row.kind === 'percent' && (figure <= 0 || figure > 100)) {
      wrong.set(at(row.id, 'value'), 'payment_share_invalid');
    }
    if (row.kind === 'amount' && figure <= 0) {
      wrong.set(at(row.id, 'value'), 'payment_amount_invalid');
    }
    const days = /^\d{1,3}$/.test(row.dueDays.trim()) ? Number(row.dueDays) : 0;
    if (row.dueRule === 'days_after_invoice' && (days < 1 || days > MILESTONE_DUE_DAYS_MAX)) {
      wrong.set(at(row.id, 'days'), 'payment_days_invalid');
    }
    if (index === rows.length - 1 && row.kind === 'amount') {
      wrong.set(at(row.id, 'kind'), 'last_payment_not_share');
    }
  }
  // Only once each figure is one: the sum is then what is wrong, and the last share puts it right.
  const last = rows.findLast((row) => row.kind === 'percent');
  const total = percentTotal(rows.filter((r) => r.kind === 'percent').map((r) => r.value));
  if (wrong.size === 0 && last !== undefined && total !== 10000) {
    wrong.set(at(last.id, 'value'), 'payment_shares_not_whole');
  }
  return wrong;
}

/** The payments of a new version of the terms. The keys come from the names. */
function stepsOf(rows: readonly Row[]): MilestoneStep[] {
  const keys = stepKeys(rows.map((r) => r.label));
  return rows.map((row, index) => {
    const figure = twoDecimals(row.value);
    return {
      key: keys[index] ?? `payment_${String(index + 1)}`,
      label: row.label.trim(),
      percent: row.kind === 'percent' ? figure : null,
      amount: row.kind === 'amount' ? figure : null,
      dueRule: row.dueRule,
      dueDays: row.dueRule === 'days_after_invoice' ? Number(row.dueDays) : null,
      loanGate: row.loanGate,
    };
  });
}

/** How many boxes differ from the terms the form started from; a payment added or removed is one. */
export function changedTerms(before: readonly Row[], now: readonly Row[]): number {
  const kept = new Map(now.map((row) => [row.id, row]));
  const removed = before.filter((row) => !kept.has(row.id)).length;
  const added = now.length - (before.length - removed);
  const changed = before.flatMap((row) => {
    const after = kept.get(row.id);
    if (after === undefined) return [];
    return (Object.keys(row) as (keyof Row)[]).filter((field) => row[field] !== after[field]);
  }).length;
  return removed + added + changed;
}

const FORM = 'terms';

/**
 * The Executive's form for a new version of one company's terms for one kind of order
 * (`finance.terms.publish`): the payments in the order the customer makes them, each a
 * percentage or a fixed amount, when it falls due and whether it waits for a customer loan. The
 * percentages' total is shown as they are typed; the server checks every rule again.
 */
export function TermsEditor({
  company,
  segment,
  initial,
}: {
  company: PageCompany;
  segment: Segment;
  initial: readonly MilestoneStep[];
}) {
  const t = useTranslations('finance');
  const parts = useTranslations('settingsParts');
  const common = useTranslations('common');
  const router = useRouter();
  const page = `/settings/payment-terms?company=${String(company.id)}&line=${segment}` as const;
  const [before] = useState<Row[]>(() => rowsOf(initial));
  const [rows, setRows] = useState(before);
  const changes = changedTerms(before, rows);
  const guard = useLeaveGuard(changes > 0);
  const [nextId, setNextId] = useState(initial.length);
  const [wrong, setWrong] = useState<Problems>(new Map());
  const sentence = useErrorWords(wrong.size > 0 ? true : undefined);
  const commaWords = useCommaWords();
  /** The box that was sent to at the last press: its sentence alone is read out. */
  const [firstWrong, setFirstWrong] = useState<string | undefined>();
  const problem = (id: number, box: Box) => {
    const reason = wrong.get(at(id, box));
    if (reason === undefined) return undefined;
    // A comma that cannot be taken is asked for as it is meant, before anything else of the figure.
    const typed = box === 'value' ? rows.find((row) => row.id === id)?.value : undefined;
    const words = commaWords(typed ?? '') ?? sentence(reason);
    // The first is read out, and has the focus; the others say so as they are reached.
    return firstWrong === at(id, box) ? <span role="alert">{words}</span> : words;
  };
  const publish = useCommand(publishPaymentTerms);
  const total = percentTotal(rows.filter((r) => r.kind === 'percent').map((r) => r.value));
  const totalText = (total / 100).toFixed(2).replace(/\.00$/, '');

  /** What was wrong at the last press is no longer said of the boxes that changed since. */
  const forget = (changed: (box: string, reason: string) => boolean) => {
    setWrong((now) => new Map([...now].filter(([box, reason]) => !changed(box, reason))));
  };
  const change = (id: number, patch: Partial<Row>) => {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const mended = (Object.keys(patch) as (keyof Row)[]).flatMap((key) => MENDS[key] ?? []);
    const boxes = mended.map((box) => at(id, box));
    // The sum is that of every share, so a change of one may put it right.
    const summed = mended.includes('value');
    forget(
      (box, reason) => boxes.includes(box) || (summed && reason === 'payment_shares_not_whole'),
    );
  };

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (publish.pending) return;
    const found = wrongTerms(rows);
    setWrong(found);
    const [first] = found.keys();
    setFirstWrong(first);
    if (first !== undefined) {
      document.getElementById(`step-${first}`)?.focus();
      return;
    }
    publish.run({ entityId: company.id, segment, steps: stepsOf(rows) }, () => {
      toast.success(t('terms.published'));
      router.push(page);
    });
  }

  return (
    <FormPage
      title={t('terms.editTitle')}
      description={`${company.name}, ${parts(`lines.${segment}`)}`}
      back={{ href: page, label: t('terms.backTo') }}
      changes={changes}
      // The answer to the try before this one goes once the boxes themselves are wrong.
      failure={<FailureMessage failure={wrong.size > 0 ? undefined : publish.failure} />}
      save={
        <Button type="submit" form={FORM} pending={publish.pending}>
          {t('terms.submit')}
        </Button>
      }
      cancel={
        <Button variant="secondary" asChild>
          <Link href={page}>{common('cancel')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="text-text-muted">{t('terms.editIntro')}</p>
        <ol className="flex flex-col gap-3" aria-label={t('terms.stepsCaption')}>
          {rows.map((row, index) => (
            <li key={row.id} className="border-border flex flex-col gap-3 rounded-lg border p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field
                  id={`step-${String(row.id)}-label`}
                  label={t('terms.label')}
                  error={problem(row.id, 'label')}
                >
                  <Input
                    value={row.label}
                    maxLength={MILESTONE_LABEL_MAX}
                    required
                    onChange={(e) => {
                      change(row.id, { label: e.target.value });
                    }}
                  />
                </Field>
                <Field
                  id={`step-${String(row.id)}-kind`}
                  label={t('terms.kind')}
                  error={problem(row.id, 'kind')}
                >
                  <Select
                    value={row.kind}
                    onChange={(e) => {
                      change(row.id, { kind: e.target.value as Row['kind'] });
                    }}
                  >
                    <option value="percent">{t('terms.kindPercent')}</option>
                    <option value="amount">{t('terms.kindAmount')}</option>
                  </Select>
                </Field>
                <Field
                  id={`step-${String(row.id)}-value`}
                  label={t('terms.value')}
                  error={problem(row.id, 'value')}
                >
                  <Input
                    value={row.value}
                    inputMode="decimal"
                    required
                    onChange={(e) => {
                      change(row.id, { value: e.target.value });
                    }}
                  />
                </Field>
                <Field id={`step-${String(row.id)}-due`} label={t('terms.dueRule')}>
                  <Select
                    value={row.dueRule}
                    onChange={(e) => {
                      change(row.id, { dueRule: e.target.value as MilestoneDueRule });
                    }}
                  >
                    {MILESTONE_DUE_RULES.map((rule) => (
                      <option key={rule} value={rule}>
                        {t(`terms.dueRules.${rule}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
                {row.dueRule === 'days_after_invoice' ? (
                  <Field
                    id={`step-${String(row.id)}-days`}
                    label={t('terms.dueDays')}
                    error={problem(row.id, 'days')}
                  >
                    <Input
                      value={row.dueDays}
                      inputMode="numeric"
                      min={1}
                      max={MILESTONE_DUE_DAYS_MAX}
                      required
                      onChange={(e) => {
                        change(row.id, { dueDays: e.target.value });
                      }}
                    />
                  </Field>
                ) : null}
                <Field id={`step-${String(row.id)}-loan`} label={t('terms.loanGate')}>
                  <Select
                    value={row.loanGate}
                    onChange={(e) => {
                      change(row.id, { loanGate: e.target.value as MilestoneLoanGate });
                    }}
                  >
                    {MILESTONE_LOAN_GATES.map((gate) => (
                      <option key={gate} value={gate}>
                        {t(`loanGate.${gate}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {rows.length > 1 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="self-start"
                  aria-label={t('terms.removeNamed', { number: index + 1 })}
                  onClick={() => {
                    setRows((current) => current.filter((r) => r.id !== row.id));
                    forget(
                      (box, reason) => box.startsWith(`${String(row.id)}-`) || OF_ALL.has(reason),
                    );
                  }}
                >
                  {t('terms.remove')}
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
        {rows.length < MILESTONE_STEPS_MAX ? (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => {
              setRows((current) => [
                ...current,
                {
                  id: nextId,
                  label: '',
                  kind: 'percent',
                  value: '',
                  dueRule: 'before_dispatch',
                  dueDays: '',
                  loanGate: 'none',
                },
              ]);
              setNextId((n) => n + 1);
              forget((_, reason) => OF_ALL.has(reason));
            }}
          >
            <AddIcon aria-hidden />
            {t('terms.addStep')}
          </Button>
        ) : null}
        <p role="status" className={total === 10000 ? 'text-text-muted' : 'text-warning'}>
          {total === 10000
            ? t('terms.percentTotal', { total: totalText })
            : t('terms.percentTotalWrong', { total: totalText })}
        </p>
      </form>
      {guard.question}
    </FormPage>
  );
}
