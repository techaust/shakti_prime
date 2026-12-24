'use client';

import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { recordStockValuation, reviseStockValuation } from '../../actions/stock-valuation';
import { STOCK_CHECK_NOTE_MAX, STOCK_CHECK_REASON_MAX } from '../../screens/contract-values';
import { formatDate, formatRupees, moneyFromTyped } from '../../screens/format';
import { stockDifference } from '../../screens/stock-valuation';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

const FORM = 'month-stock';

/** The month's record as it stands, when the form corrects one. */
export interface RecordedMonth {
  version: number;
  tallyValue: string;
  note: string;
}

/**
 * Record a month's stock (`finance.stock_valuation.record`), or correct one that is recorded
 * (`finance.stock_valuation.revise`, with the reason): Tally's closing value is typed, ours stands
 * beside it and the difference is said as it is typed. The server works its own figures out again.
 */
export function MonthStockForm({
  entityId,
  company,
  month,
  months,
  value,
  recorded,
  back,
}: {
  entityId: number;
  company: string;
  month: { key: string; name: string; end: string };
  /** The months a person may choose, with the page of each. */
  months: readonly { key: string; name: string; href: Route }[];
  /** The stock's value here at the month's close; for a recorded month, as it was recorded. */
  value: string;
  recorded: RecordedMonth | undefined;
  back: { href: Route; label: string };
}) {
  const t = useTranslations('stockValuation.form');
  const router = useRouter();
  const saved = {
    tallyValue: recorded?.tallyValue ?? '',
    note: recorded?.note ?? '',
    reason: '',
  };
  const [typed, setTyped] = useState(saved);
  const [tried, setTried] = useState(false);
  const recording = useCommand(recordStockValuation);
  const revising = useCommand(reviseStockValuation);
  const { pending, failure } = recorded === undefined ? recording : revising;
  const { fieldError, formFailure } = useFieldFailure(failure, ['tallyValue', 'note', 'reason']);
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
  const difference = tallyValue === undefined ? undefined : stockDifference(value, tallyValue);
  const noReason = recorded !== undefined && typed.reason.trim() === '';

  const change = (name: keyof typeof typed) => (text: string) => {
    setTyped((before) => ({ ...before, [name]: text }));
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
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
      recording.run(input, done(t('recorded', { month: month.name })));
    } else {
      revising.run(
        { ...input, version: recorded.version, reason: typed.reason.trim() },
        done(t('corrected', { month: month.name })),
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
        <Button type="submit" form={FORM} pending={pending}>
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
          error={tried && tallyValue === undefined ? t('valueInvalid') : fieldError('tallyValue')}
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
              { id: 'here', label: t('here'), value: formatRupees(value), numeric: true },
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
                    ? t('notTyped')
                    : t(`stands.${difference.stands}`, { by: formatRupees(difference.by) }),
                numeric: true,
              },
            ]}
          />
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
            <FailureMessage failure={formFailure} />
          </div>
        )}
      </form>
      {guard.question}
    </FormPage>
  );
}
