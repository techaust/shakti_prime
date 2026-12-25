'use client';

import type {
  IncentiveMode,
  IncentiveRelease,
  IncentiveRuleDto,
  StaffRoleKey,
  TargetMetric,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { publishIncentiveRule } from '../../actions/incentives';
import { monthName } from '../../screens/calendar-days';
import {
  INCENTIVE_MODES,
  INCENTIVE_RELEASES,
  INCENTIVE_ROLE_KEYS,
  INCENTIVE_SLAB_PCT_MAX,
  INCENTIVE_SLABS_MAX,
  TARGET_METRICS,
} from '../../screens/contract-values';
import {
  effectFrom,
  effectKey,
  inOrder,
  paidWithOrder,
  plainNumber,
  readLevels,
  rulesHref,
  type NewestVersions,
  type RuleEffects,
  type TypedLevel,
} from '../../screens/incentive-rules';
import type { CompanyInView } from '../../screens/setting-company';
import { useFieldFailure } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { EffectOfRule, RuleInWords } from './incentive-rule-words';
import { useSettingValues } from './setting-lists';
import { goToProblem, SettingForm } from './setting-parts';

const EMPTY_LEVEL = { fromPct: '', perUnit: '' };

/**
 * A new version of a company's incentive rule for a role and what is counted
 * (`hr.incentive.rule.publish`), on a page of its own. Nothing is chosen beforehand but this
 * month, or the values of the version it starts from. Before it is published it is read back in
 * words, with what it does to the rules there are.
 */
export function IncentiveRuleForm({
  company,
  from,
  roleNames,
  effects,
  newest,
  months,
}: {
  company: CompanyInView;
  /** The version whose values the form starts with. */
  from: IncentiveRuleDto | undefined;
  roleNames: Readonly<Record<string, string>>;
  effects: RuleEffects;
  /** The versions the page read, over which this one is published. */
  newest: NewestVersions;
  /** The months it can start from, this one first. */
  months: readonly string[];
}) {
  const t = useTranslations('incentives.rules');
  const metrics = useTranslations('incentives.metric');
  const router = useRouter();
  const { run, pending, failure } = useCommand(publishIncentiveRule);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'roleKey',
    'metric',
    'slabs',
    'mode',
    'releaseOn',
    'effectiveFrom',
  ]);
  const [thisMonth = ''] = months;
  const { values, set, changes } = useSettingValues<{
    role: StaffRoleKey | '';
    metric: TargetMetric | undefined;
    levels: readonly TypedLevel[];
    mode: IncentiveMode | undefined;
    release: IncentiveRelease | undefined;
    month: string;
  }>({
    role: from?.roleKey ?? '',
    metric: from?.metric,
    levels:
      from === undefined || from.slabs.length === 0
        ? [{ id: 1, ...EMPTY_LEVEL }]
        : inOrder(from.slabs).map((slab, i) => ({
            id: i + 1,
            fromPct: plainNumber(slab.fromPct),
            perUnit: plainNumber(slab.perUnit),
          })),
    mode: from?.mode ?? undefined,
    release: from?.releaseOn ?? undefined,
    month: thisMonth,
  });
  const nextId = useRef(values.levels.length + 1);
  const [tried, setTried] = useState(false);
  const commaWords = useCommaWords();
  const { role, metric, levels, mode, month } = values;
  // Only an order can wait for its own payment; everything else waits for HR.
  const release =
    metric === undefined || paidWithOrder(metric) ? values.release : 'month_confirmed';
  const { problems: wrongLevels, slabs } = readLevels(levels);
  const problems = {
    'rule-role': role === '' ? t('form.roleMissing') : undefined,
    'rule-metric': metric === undefined ? t('form.metricMissing') : undefined,
    ...Object.fromEntries(
      levels.flatMap(({ id, fromPct, perUnit }) => [
        [
          levelBox(id, 'from'),
          wrongLevels[id]?.fromPct === undefined
            ? undefined
            : (commaWords(fromPct) ??
              t(`form.${wrongLevels[id].fromPct}`, { most: INCENTIVE_SLAB_PCT_MAX })),
        ],
        [
          levelBox(id, 'rate'),
          wrongLevels[id]?.perUnit === undefined
            ? undefined
            : (commaWords(perUnit) ?? t(`form.${wrongLevels[id].perUnit}`)),
        ],
      ]),
    ),
    'rule-mode': mode === undefined ? t('form.modeMissing') : undefined,
    'rule-release': release === undefined ? t('form.releaseMissing') : undefined,
  } as Readonly<Record<string, string | undefined>>;
  const said = (box: string) => (tried ? problems[box] : undefined);
  const back = { href: rulesHref(company.id), label: t('title') };
  const units =
    metric === undefined ? undefined : { one: t(`one.${metric}`), many: t(`many.${metric}`) };

  function submit() {
    setTried(true);
    if (goToProblem(problems)) return;
    if (role === '' || metric === undefined || mode === undefined) return;
    if (release === undefined || slabs === undefined) return;
    run(
      {
        entityId: company.id,
        roleKey: role,
        metric,
        mode,
        releaseOn: release,
        effectiveFrom: month,
        slabs,
        expectedVersion: newest[effectKey(role, metric)] ?? null,
      },
      () => {
        toast.success(t('form.published'));
        router.push(back.href);
      },
      {
        // Another may have changed the rules: what this one does to them is worked out anew, with
        // what was typed kept, and it is what the next press goes by.
        onFailed: ({ error }) => {
          if (error !== 'connection_lost') router.refresh();
        },
      },
    );
  }

  const setLevel = (id: number, patch: Partial<TypedLevel>) => {
    set({ levels: levels.map((level) => (level.id === id ? { ...level, ...patch } : level)) });
  };
  return (
    <SettingForm
      title={t(from === undefined ? 'form.title' : 'form.changeTitle')}
      description={t('form.intro', { company: company.name })}
      back={back}
      changes={changes}
      pending={pending}
      submitLabel={t('form.submit')}
      failure={formFailure}
      onSubmit={submit}
      onClose={() => {
        router.push(back.href);
      }}
    >
      <Field
        id="rule-role"
        label={t('form.role')}
        error={said('rule-role') ?? fieldError('roleKey')}
      >
        <Select
          value={role}
          onChange={(event) => {
            set({ role: event.currentTarget.value as StaffRoleKey });
          }}
        >
          <option value="" disabled>
            {t('form.roleChoose')}
          </option>
          {INCENTIVE_ROLE_KEYS.map((key) => (
            <option key={key} value={key}>
              {roleNames[key]}
            </option>
          ))}
        </Select>
      </Field>
      <RadioField
        legend={t('form.metric')}
        name="rule-metric"
        look="chips"
        value={metric}
        onValueChange={(next) => {
          set({ metric: next });
        }}
        options={TARGET_METRICS.map((key) => ({ value: key, label: metrics(key) }))}
        error={said('rule-metric') ?? fieldError('metric')}
      />
      <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby="rule-levels-help">
        <legend className="text-text-muted mb-1.5 font-medium">{t('form.levels')}</legend>
        <p id="rule-levels-help" className="text-text-subtle text-caption">
          {t('form.levelsHelp')}
        </p>
        <ol className="flex flex-col gap-3">
          {levels.map((level, i) => (
            <li key={level.id}>
              <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
                <legend className="sr-only">{t('form.levelName', { number: i + 1 })}</legend>
                <Field
                  id={levelBox(level.id, 'from')}
                  label={t('form.fromPct')}
                  error={said(levelBox(level.id, 'from'))}
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={8}
                    value={level.fromPct}
                    onChange={(event) => {
                      setLevel(level.id, { fromPct: event.currentTarget.value });
                    }}
                  />
                </Field>
                <Field
                  id={levelBox(level.id, 'rate')}
                  label={
                    units === undefined
                      ? t('form.perUnitPlain')
                      : t('form.perUnit', { one: units.one })
                  }
                  error={said(levelBox(level.id, 'rate'))}
                  {...(levels.length === 1
                    ? {}
                    : {
                        actions: (
                          <Button
                            variant="secondary"
                            aria-label={t('form.removeLabel', { number: i + 1 })}
                            onClick={() => {
                              const beside = levels[i + 1] ?? levels[i - 1];
                              set({ levels: levels.filter((l) => l.id !== level.id) });
                              if (beside === undefined) return;
                              document.getElementById(levelBox(beside.id, 'from'))?.focus();
                            }}
                          >
                            {t('form.remove')}
                          </Button>
                        ),
                      })}
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={20}
                    value={level.perUnit}
                    onChange={(event) => {
                      setLevel(level.id, { perUnit: event.currentTarget.value });
                    }}
                  />
                </Field>
              </fieldset>
            </li>
          ))}
        </ol>
        {levels.length < INCENTIVE_SLABS_MAX ? (
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                const id = nextId.current++;
                set({ levels: [...levels, { id, ...EMPTY_LEVEL }] });
                // The box is drawn first.
                requestAnimationFrame(() => {
                  document.getElementById(levelBox(id, 'from'))?.focus();
                });
              }}
            >
              <AddIcon aria-hidden />
              {t('form.add')}
            </Button>
          </div>
        ) : (
          <p className="text-text-muted">{t('form.most', { most: INCENTIVE_SLABS_MAX })}</p>
        )}
        {fieldError('slabs')}
      </fieldset>
      <RadioField
        legend={t('form.mode')}
        name="rule-mode"
        value={mode}
        onValueChange={(next) => {
          set({ mode: next });
        }}
        options={INCENTIVE_MODES.map((key) => ({
          value: key,
          label: units === undefined ? t(`form.${key}Plain`) : t(`form.${key}`, units),
        }))}
        error={said('rule-mode') ?? fieldError('mode')}
      />
      {metric === undefined || paidWithOrder(metric) ? (
        <RadioField
          legend={t('form.releaseOn')}
          name="rule-release"
          value={release}
          onValueChange={(next) => {
            set({ release: next });
          }}
          options={INCENTIVE_RELEASES.map((key) => ({
            value: key,
            label: t(`form.release.${key}`),
          }))}
          error={said('rule-release') ?? fieldError('releaseOn')}
        />
      ) : (
        <dl className="flex flex-col gap-0.5">
          <dt className="text-text-muted font-medium">{t('form.releaseOn')}</dt>
          <dd>{t('form.release.month_confirmed')}</dd>
          <dd className="text-text-muted">{t('form.releaseOnly')}</dd>
        </dl>
      )}
      <Field id="rule-month" label={t('form.month')} error={fieldError('effectiveFrom')}>
        <Select
          value={month}
          onChange={(event) => {
            set({ month: event.currentTarget.value });
          }}
        >
          {months.map((m) => (
            <option key={m} value={m}>
              {m === thisMonth ? t('form.thisMonth', { month: monthName(m) }) : monthName(m)}
            </option>
          ))}
        </Select>
      </Field>
      <Section title={t('form.inWords')}>
        {role === '' ||
        metric === undefined ||
        mode === undefined ||
        release === undefined ||
        slabs === undefined ? (
          <p className="text-text-muted">{t('form.inWordsWaiting')}</p>
        ) : (
          <div className="border-border flex min-w-0 flex-col gap-2 rounded-xl border p-4">
            <p className="font-semibold">
              {t('form.reading', { role: roleNames[role] ?? role, month: monthName(month) })}
            </p>
            <RuleInWords metric={metric} mode={mode} releaseOn={release} slabs={slabs} />
            <EffectOfRule effect={effectFrom(effects, role, metric, month)} month={month} />
          </div>
        )}
      </Section>
    </SettingForm>
  );
}

const levelBox = (id: number, box: 'from' | 'rate') => `rule-level-${String(id)}-${box}`;
