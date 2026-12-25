'use client';

import type {
  LeadSourceDto,
  ScoreFactor,
  ScoreRuleDto,
  Segment,
  SystemSizeUnit,
} from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { AddIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { setScoreRules } from '../../actions/crm-settings';
import { SCORE_FACTORS, SEGMENTS, SYSTEM_SIZE_UNITS } from '../../screens/contract-values';
import {
  decimalOrUndefined,
  emptyRule,
  rowsChanged,
  ruleDraft,
  scoreRulesInput,
  wholeOrEmpty,
  type RuleDraft,
} from '../../screens/pipeline-settings';
import { useFieldFailure } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { PageLink } from '../settings-work/page-link';
import { useFocusNext } from '../settings-work/use-focus-next';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

const FORM = 'score-form';
const ADD = 'score-add';
const place = (rowId: string, part: string) => `rule-${rowId}-${part}`;

/**
 * The lead score rules of one scope, changed as a list and saved as a set (`crm.score_rule.set`),
 * which scores the scope's open leads again in the same change.
 */
export function ScoreForm({
  scope,
  whose,
  initial,
  sources,
  back,
}: {
  scope: { entityId: number | null; segment: Segment | null };
  /** The company and the business line in a sentence. */
  whose: string;
  initial: readonly ScoreRuleDto[];
  sources: readonly LeadSourceDto[];
  /** The page the score is read on. */
  back: Route;
}) {
  const t = useTranslations('pipelineSettings');
  const shared = useTranslations('settingsWork');
  const [opened] = useState(() => initial.map(ruleDraft));
  const [shown, setShown] = useState(() => initial.map((r) => r.id));
  const { form, change, changes, question, saved } = useSettingForm<RuleDraft[]>({
    opened,
    changesOf: rowsChanged,
    back,
  });
  const focusNext = useFocusNext();
  const save = useCommand(setScoreRules);
  const [sentRows, setSentRows] = useState<readonly string[]>([]);
  /** Whether the last press found a box that holds no number, so that each such box says so. */
  const [asked, setAsked] = useState(false);
  const { fieldError, formFailure } = useFieldFailure(
    save.failure,
    sentRows.map((_, i) => `rules.${String(i)}`),
  );

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (changes === 0) {
      toast(t('nothingToSave'));
      return;
    }
    const wrong = form.find((d) => wrongBox(d) !== undefined);
    setAsked(wrong !== undefined);
    if (wrong !== undefined) {
      document.getElementById(place(wrong.rowId, wrongBox(wrong) ?? 'points'))?.focus();
      return;
    }
    setSentRows(form.map((d) => d.rowId));
    save.run(scoreRulesInput(scope, shown, form), ({ rules, rescored }) => {
      setShown(rules.map((r) => r.id));
      saved(form, form, t('rulesSaved', { count: rescored }));
    });
  }

  const addButton = (
    <Button
      id={ADD}
      variant="secondary"
      onClick={() => {
        const rowId = crypto.randomUUID();
        change((all) => [...all, emptyRule(rowId)]);
        focusNext(place(rowId, 'factor'));
      }}
    >
      <AddIcon aria-hidden />
      {t('addRule')}
    </Button>
  );

  return (
    <FormPage
      title={t('scoring')}
      description={whose}
      back={{ href: back, label: t('resultsTitle') }}
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back}>{shared('cancel')}</PageLink>
        </Button>
      }
      failure={
        <FormFailure
          failure={formFailure}
          setting="score"
          fieldName={(field) => t(`factor.${field as ScoreFactor}`)}
        />
      }
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('saveRules')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="text-text-muted">{t('scoreAtOnce')}</p>
        {form.length === 0 ? (
          <EmptyState title={t('rulesNone')} message={t('rulesEmpty')} action={addButton} />
        ) : (
          <ol className="flex flex-col">
            {form.map((d, i) => {
              const at = sentRows.indexOf(d.rowId);
              return (
                <li key={d.rowId} className="border-border border-b py-4">
                  <RuleRow
                    draft={d}
                    number={i + 1}
                    sources={sources}
                    asked={asked}
                    refused={at === -1 ? undefined : fieldError(`rules.${String(at)}`)}
                    onChange={(patch) => {
                      change((all) =>
                        all.map((x) => (x.rowId === d.rowId ? { ...x, ...patch } : x)),
                      );
                    }}
                    onRemove={() => {
                      const next = form[i + 1] ?? form[i - 1];
                      change((all) => all.filter((x) => x.rowId !== d.rowId));
                      focusNext(next === undefined ? ADD : place(next.rowId, 'factor'));
                    }}
                  />
                </li>
              );
            })}
          </ol>
        )}
        {form.length === 0 ? null : <div>{addButton}</div>}
      </form>
      {question}
    </FormPage>
  );
}

type NumberBox = 'points' | 'min' | 'max';
/** Whether a box is counted whole: points and days are, a size is not. */
const isWhole = (d: RuleDraft, box: NumberBox) => box === 'points' || d.factor === 'age_days';
/** Whether something stands in a box that is no number; an empty one is the command's to judge. */
const holdsNone = (d: RuleDraft, box: NumberBox) =>
  Number.isNaN(isWhole(d, box) ? wholeOrEmpty(d[box]) : decimalOrUndefined(d[box]));

/** The first box of a rule that holds no number, though something was typed. */
function wrongBox(d: RuleDraft): NumberBox | undefined {
  const ranged = d.factor === 'system_size' || d.factor === 'age_days';
  const boxes = ranged ? (['points', 'min', 'max'] as const) : (['points'] as const);
  return boxes.find((box) => holdsNone(d, box));
}

function toggle<T>(list: readonly T[], item: T, on: boolean): T[] {
  return on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item);
}

function RuleRow({
  draft: d,
  number,
  sources,
  asked,
  refused,
  onChange,
  onRemove,
}: {
  draft: RuleDraft;
  number: number;
  sources: readonly LeadSourceDto[];
  /** Whether a box says how to write the number it does not hold. */
  asked: boolean;
  /** Why the rule was not taken, under what it looks at. */
  refused: ReactNode;
  onChange: (patch: Partial<RuleDraft>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('pipelineSettings');
  const lines = useTranslations('activity.values.segment');
  const id = (part: string) => place(d.rowId, part);
  const legend = t('ruleLegend', { position: number });
  const commaWords = useCommaWords();
  const words = useTranslations('common.number');
  const wrong = (box: NumberBox) => {
    if (!asked || !holdsNone(d, box)) return undefined;
    const whole = isWhole(d, box);
    return commaWords(d[box], whole) ?? words(whole ? 'whole' : 'figure');
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{legend}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field id={id('factor')} label={t('ruleFactor')} error={refused}>
          <Select
            value={d.factor}
            onChange={(event) => {
              onChange({ factor: event.target.value as ScoreFactor });
            }}
          >
            {SCORE_FACTORS.map((factor) => (
              <option key={factor} value={factor}>
                {t(`factor.${factor}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={id('points')}
          label={t('rulePoints')}
          helper={t('pointsHelper')}
          error={wrong('points')}
        >
          <Input
            autoComplete="off"
            value={d.points}
            onChange={(event) => {
              onChange({ points: event.target.value });
            }}
          />
        </Field>
      </div>

      {d.factor === 'source' ? (
        <Choices
          legend={t('sources')}
          items={sources.map((s) => ({ value: s.code, label: s.name }))}
          chosen={d.sourceCodes}
          onToggle={(code, on) => {
            onChange({ sourceCodes: toggle(d.sourceCodes, code, on) });
          }}
        />
      ) : null}
      {d.factor === 'segment' ? (
        <Choices
          legend={t('segments')}
          items={SEGMENTS.map((s) => ({ value: s, label: lines(s) }))}
          chosen={d.segments}
          onToggle={(segment, on) => {
            onChange({ segments: toggle(d.segments, segment as Segment, on) });
          }}
        />
      ) : null}
      {d.factor === 'district' ? (
        <Field id={id('districts')} label={t('districts')} helper={t('districtsHelper')}>
          <Input
            value={d.districts}
            maxLength={2000}
            autoComplete="off"
            onChange={(event) => {
              onChange({ districts: event.target.value });
            }}
          />
        </Field>
      ) : null}
      {d.factor === 'system_size' || d.factor === 'age_days' ? (
        <div className="grid items-start gap-3 sm:grid-cols-3">
          {d.factor === 'system_size' ? (
            <Field id={id('unit')} label={t('unit')}>
              <Select
                value={d.unit}
                onChange={(event) => {
                  onChange({ unit: event.target.value as SystemSizeUnit });
                }}
              >
                {SYSTEM_SIZE_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit === 'kw' ? t('unitKw') : t('unitHp')}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            id={id('min')}
            label={d.factor === 'age_days' ? t('ageFrom') : t('sizeFrom')}
            helper={t('rangeHelper')}
            error={wrong('min')}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={d.min}
              onChange={(event) => {
                onChange({ min: event.target.value });
              }}
            />
          </Field>
          <Field
            id={id('max')}
            label={d.factor === 'age_days' ? t('ageTo') : t('sizeTo')}
            error={wrong('max')}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={d.max}
              onChange={(event) => {
                onChange({ max: event.target.value });
              }}
            />
          </Field>
        </div>
      ) : null}
      {d.factor === 'system_size' ? (
        <p className="text-text-muted">{t('sizeNotRecorded')}</p>
      ) : null}
      <div className="flex justify-end">
        <Button variant="ghost" aria-label={t('removeLabel', { name: legend })} onClick={onRemove}>
          {t('remove')}
        </Button>
      </div>
    </fieldset>
  );
}

function Choices({
  legend,
  items,
  chosen,
  onToggle,
}: {
  legend: string;
  items: { value: string; label: string }[];
  chosen: readonly string[];
  onToggle: (value: string, on: boolean) => void;
}) {
  return (
    <fieldset>
      <legend className="text-text-muted mb-1 font-medium">{legend}</legend>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {items.map((item) => (
          <CheckField
            key={item.value}
            label={item.label}
            checked={chosen.includes(item.value)}
            onChange={(event) => {
              onToggle(item.value, event.target.checked);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
