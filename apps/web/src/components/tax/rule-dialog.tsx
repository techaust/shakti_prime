'use client';

import { DateInput, Field, Input, Select, toast, type ReturnFocusTo } from '@shakti/ui';
import type { Segment } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setCompositeRule } from '../../actions/tax';
import { percentFromTyped } from '../../screens/catalogue';
import { FormDialog } from '../companies/form-dialog';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useStartQuestion } from './use-start-question';

const FIELDS = [
  'segment',
  'goodsSharePct',
  'servicesSharePct',
  'goodsRatePct',
  'servicesRatePct',
  'effectiveFrom',
  'lastDay',
] as const;

const PERCENTS = ['goodsSharePct', 'servicesSharePct', 'goodsRatePct', 'servicesRatePct'] as const;
type PercentField = (typeof PERCENTS)[number];
type Problem = PercentField | 'shares' | 'from' | 'to' | 'order';

/** Adds the goods and services split of a composite supply for a business line (`tax.composite.set`). */
export function RuleDialog({
  segments,
  today,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  /** The business lines whose supply and installation are taxed as one job. */
  segments: readonly Segment[];
  /** The day in India, as `YYYY-MM-DD`. */
  today: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('taxSettings.ruleDialog');
  const activity = useTranslations('activity');
  const { run, pending, failure } = useCommand(setCompositeRule);
  const { ask, question } = useStartQuestion(today, 'rule-from', run);
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const [problems, setProblems] = useState<ReadonlySet<Problem>>(new Set());
  const [toText, setToText] = useState('');

  const labels: Record<PercentField, string> = {
    goodsSharePct: t('goodsShare'),
    servicesSharePct: t('servicesShare'),
    goodsRatePct: t('goodsRate'),
    servicesRatePct: t('servicesRate'),
  };

  function submit(data: FormData) {
    const found = new Set<Problem>();
    const values: Partial<Record<PercentField, string>> = {};
    for (const f of PERCENTS) {
      const value = percentFromTyped(formText(data, f));
      if (value === undefined) found.add(f);
      else values[f] = value;
    }
    const { goodsSharePct, servicesSharePct, goodsRatePct, servicesRatePct } = values;
    if (
      goodsSharePct !== undefined &&
      servicesSharePct !== undefined &&
      Math.round(Number(goodsSharePct) * 100) + Math.round(Number(servicesSharePct) * 100) !==
        10_000
    ) {
      found.add('shares');
    }
    const effectiveFrom = formText(data, 'effectiveFrom');
    const lastDay = formText(data, 'lastDay');
    if (effectiveFrom === '') found.add('from');
    if (toText.trim() !== '' && lastDay === '') found.add('to');
    if (effectiveFrom !== '' && lastDay !== '' && lastDay < effectiveFrom) found.add('order');
    setProblems(found);
    if (
      found.size > 0 ||
      goodsSharePct === undefined ||
      servicesSharePct === undefined ||
      goodsRatePct === undefined ||
      servicesRatePct === undefined
    ) {
      return;
    }
    ask(
      {
        segment: formText(data, 'segment'),
        goodsSharePct,
        servicesSharePct,
        goodsRatePct,
        servicesRatePct,
        effectiveFrom,
        ...(lastDay === '' ? {} : { lastDay }),
      },
      () => {
        toast.success(t('done'));
        onSaved();
      },
    );
  }

  const percentError = (f: PercentField) => {
    if (problems.has(f)) return t('percentWrong');
    if (f === 'servicesSharePct' && problems.has('shares')) return t('sharesWrong');
    return fieldError(f);
  };

  return (
    <FormDialog
      title={t('title')}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onSubmit={submit}
      onClose={onClose}
      asks={question}
    >
      <Field
        id="rule-segment"
        label={t('segment')}
        helper={t('segmentHelper')}
        error={fieldError('segment')}
      >
        <Select name="segment" defaultValue={segments[0]}>
          {segments.map((s) => (
            <option key={s} value={s}>
              {activity(`values.segment.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {PERCENTS.map((f) => (
          <Field
            key={f}
            id={`rule-${f}`}
            label={labels[f]}
            helper={f.endsWith('SharePct') ? t('shareHelper') : undefined}
            error={percentError(f)}
          >
            <Input
              name={f}
              inputMode="decimal"
              maxLength={6}
              autoComplete="off"
              className="tabular-nums"
            />
          </Field>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="rule-from"
          label={t('from')}
          error={problems.has('from') ? t('dateWrong') : fieldError('effectiveFrom')}
        >
          <DateInput name="effectiveFrom" />
        </Field>
        <Field
          id="rule-to"
          label={t('to')}
          helper={t('toHelper')}
          error={
            problems.has('to')
              ? t('dateWrong')
              : problems.has('order')
                ? t('lastDayTooSoon')
                : fieldError('lastDay')
          }
        >
          <DateInput
            name="lastDay"
            onValueChange={(_iso, text) => {
              setToText(text);
            }}
          />
        </Field>
      </div>
    </FormDialog>
  );
}
