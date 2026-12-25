'use client';

import type { MonthStockValueDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { ActionResult } from '../../actions/result';
import { recordStockValuation, reviseStockValuation } from '../../actions/stock-valuation';
import { STOCK_CHECK_NOTE_MAX, STOCK_CHECK_REASON_MAX } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { stockDifference } from '../../screens/stock-valuation';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { useChangeWords } from './use-change-words';

const FORM = 'month-stock';

/** The month's record as it stands, when the form corrects one. */
export interface RecordedMonth {
  version: number;
  tallyValue: string;
  note: string;
}

/** Our stock's value: known, or still being added up when the page is shown. */
type StockHere = string | Promise<ActionResult<MonthStockValueDto>>;

/** The value once it is there, whether it is still being added up, and whether that failed. */
function useStockHere(
  from: StockHere,
): { state: 'adding' | 'failed'; here?: undefined } | { state: 'here'; here: string } {
  const [read, setRead] = useState<{ from: StockHere; here?: string }>();
  useEffect(() => {
    if (typeof from === 'string') return;
    let wanted = true;
    from.then(
      (answer) => {
        if (wanted) setRead({ from, ...(answer.ok ? { here: answer.data.bosValue } : {}) });
      },
      () => {
        if (wanted) setRead({ from });
      },
    );
    return () => {
      wanted = false;
    };
  }, [from]);
  if (typeof from === 'string') return { here: from, state: 'here' };
  if (read?.from !== from) return { state: 'adding' };
  return read.here === undefined ? { state: 'failed' } : { here: read.here, state: 'here' };
}

/**
 * Record a month's stock (`finance.stock_valuation.record`), or correct one that is recorded
 * (`finance.stock_valuation.revise`, with the reason): Tally's closing value is typed, ours stands
 * beside it and the difference is said as it is typed. Ours is added up over the whole stock
 * ledger, so the form is there at once and the figure comes to it. The server works its own figures
 * out again, and records nothing when ours is no longer the one shown. When a colleague recorded or
 * corrected the month meanwhile the form says who and what, keeps what was typed, and goes on as a
 * correction of theirs.
 */
export function MonthStockForm({
  entityId,
  company,
  month,
  months,
  value,
  recorded: opened,
  back,
}: {
  entityId: number;
  company: string;
  month: { key: string; name: string; end: string };
  /** The months a person may choose, with the page of each. */
  months: readonly { key: string; name: string; href: Route }[];
  /** The stock's value here at the month's close; for a recorded month, as it was recorded. */
  value: StockHere;
  recorded: RecordedMonth | undefined;
  back: { href: Route; label: string };
}) {
  const t = useTranslations('stockValuation.form');
  const router = useRouter();
  const changeWords = useChangeWords();
  const changed = useTranslations('moneyChanged');
  // What a colleague left of the month since the page was read: the form then corrects that.
  const [since, setSince] = useState<RecordedMonth & { bosValue: string }>();
  const recorded = since ?? opened;
  const { here, state } = useStockHere(since?.bosValue ?? value);
  const saved = {
    tallyValue: recorded?.tallyValue ?? '',
    note: recorded?.note ?? '',
    reason: '',
  };
  const [typed, setTyped] = useState(saved);
  const [tried, setTried] = useState(false);
  const recording = useCommand(recordStockValuation);
  const revising = useCommand(reviseStockValuation);
  const last =
    opened === undefined && !revising.pending && !revising.failure ? recording : revising;
  const { pending, failure } = last;
  const { fieldError, formFailure } = useFieldFailure(failure, ['tallyValue', 'note', 'reason']);
  const commaWords = useCommaWords();
  // On a phone Record stands in the bar and the refusal under the last box: it is brought into sight.
  const refusal = useRef<HTMLDivElement>(null);
  const refused = formFailure?.attempt;
  useEffect(() => {
    if (refused !== undefined) refusal.current?.scrollIntoView({ block: 'nearest' });
  }, [refused]);
  const changes = (['tallyValue', 'note', 'reason'] as const).filter(
    (name) => typed[name].trim() !== saved[name],
  ).length;
  const guard = useLeaveGuard(changes > 0);

  const tallyValue = moneyFromTyped(typed.tallyValue);
  const difference =
    tallyValue === undefined || here === undefined ? undefined : stockDifference(here, tallyValue);
  const noReason = recorded !== undefined && typed.reason.trim() === '';

  const keepOn = ({ error, moneyChanged: now }: CommandFailure) => {
    if (error === 'stock_value_changed') router.refresh();
    if (now?.what !== 'month_stock') return;
    const theirs = { tallyValue: now.tallyValue, note: now.note ?? '' };
    // A box nobody typed in says what is recorded now; what was typed stays.
    setTyped((before) => ({
      ...before,
      tallyValue: before.tallyValue === saved.tallyValue ? theirs.tallyValue : before.tallyValue,
      note: before.note === saved.note ? theirs.note : before.note,
    }));
    setSince({ version: now.version, bosValue: now.bosValue, ...theirs });
    setTried(false);
  };

  const change = (name: keyof typeof typed) => (text: string) => {
    setTyped((before) => ({ ...before, [name]: text }));
  };

  const sentenceOf = ({ sentence, moneyChanged: now }: CommandFailure) => {
    if (now === undefined) return sentence;
    const note = now.what === 'month_stock' ? now.note : null;
    return [
      changeWords(now),
      ...(note === null ? [] : [changed('monthNote', { note })]),
      changed('monthNext'),
    ].join(' ');
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || here === undefined) return;
    setTried(true);
    if (tallyValue === undefined || noReason) {
      document.getElementById(tallyValue === undefined ? 'tally-value' : 'reason')?.focus();
      return;
    }
    const note = typed.note.trim();
    const input = {
      entityId,
      month: month.key,
      tallyValue,
      ...(note === '' ? {} : { note }),
    };
    const done = (said: string) => () => {
      toast.success(said);
      router.push(back.href);
    };
    if (recorded === undefined) {
      recording.run({ ...input, shownValue: here }, done(t('recorded', { month: month.name })), {
        onFailed: keepOn,
      });
    } else {
      revising.run(
        { ...input, version: recorded.version, reason: typed.reason.trim() },
        done(t('corrected', { month: month.name })),
        { onFailed: keepOn },
      );
    }
  }

  return (
    <FormPage
      title={t(recorded === undefined ? 'title' : 'correctTitle', { month: month.name })}
      description={t('asOn', { company, day: formatDate(month.end) })}
      back={back}
      changes={changes}
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{t('cancel')}</Link>
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={pending} disabled={here === undefined}>
          {t(recorded === undefined ? 'record' : 'save')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field id="month" label={t('month')} helper={t('monthHelper')}>
          <Select
            value={month.key}
            onChange={(event) => {
              const chosen = months.find((m) => m.key === event.target.value);
              if (chosen === undefined) return;
              guard.ask(() => {
                router.replace(chosen.href);
              });
            }}
          >
            {months.map((m) => (
              <option key={m.key} value={m.key}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="tally-value"
          label={t('tallyValue')}
          helper={t('tallyValueHelper')}
          error={
            tried && tallyValue === undefined
              ? (commaWords(typed.tallyValue) ?? t('valueInvalid'))
              : fieldError('tallyValue')
          }
        >
          <Input
            name="tallyValue"
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            required
            value={typed.tallyValue}
            onChange={(event) => {
              change('tallyValue')(event.target.value);
            }}
          />
        </Field>
        <div className="border-border rounded-xl border px-4.5 py-4" aria-live="polite">
          <Facts
            items={[
              {
                id: 'here',
                label: t('here'),
                value: state === 'here' ? formatRupees(here) : t(`${state}.value`),
                numeric: here !== undefined,
              },
              {
                id: 'tally',
                label: t('inTally'),
                value: tallyValue === undefined ? t('notTyped') : formatRupees(tallyValue),
                numeric: true,
              },
              {
                id: 'difference',
                label: t('difference'),
                value:
                  difference === undefined
                    ? t(tallyValue === undefined ? 'notTyped' : 'notYet')
                    : t(`stands.${difference.stands}`, { by: formatRupees(difference.by) }),
                numeric: true,
              },
            ]}
          />
          {state === 'here' ? null : (
            <p className="text-text-muted text-body-dense mt-3">{t(`${state}.note`)}</p>
          )}
          {state !== 'failed' ? null : (
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => {
                router.refresh();
              }}
            >
              {t('failed.again')}
            </Button>
          )}
        </div>
        <Field id="note" label={t('note')} helper={t('noteHelper')} error={fieldError('note')}>
          <Textarea
            name="note"
            rows={2}
            maxLength={STOCK_CHECK_NOTE_MAX}
            value={typed.note}
            onChange={(event) => {
              change('note')(event.target.value);
            }}
          />
        </Field>
        {recorded === undefined ? null : (
          <Field
            id="reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={tried && noReason ? t('reasonMissing') : fieldError('reason')}
          >
            <Textarea
              name="reason"
              rows={2}
              required
              maxLength={STOCK_CHECK_REASON_MAX}
              value={typed.reason}
              onChange={(event) => {
                change('reason')(event.target.value);
              }}
            />
          </Field>
        )}
        {formFailure === undefined ? null : (
          <div ref={refusal}>
            <FailureMessage failure={{ ...formFailure, sentence: sentenceOf(formFailure) }} />
          </div>
        )}
      </form>
      {guard.question}
    </FormPage>
  );
}
