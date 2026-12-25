'use client';

import type {
  IncentiveMode,
  IncentiveRelease,
  IncentiveRuleDto,
  StaffRoleKey,
  TargetMetric,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { archiveIncentiveRule, publishIncentiveRule } from '../../actions/incentives';
import {
  INCENTIVE_MODES,
  INCENTIVE_ORDER_METRICS,
  INCENTIVE_RELEASES,
  INCENTIVE_ROLE_KEYS,
  INCENTIVE_SLAB_PCT_MAX,
  INCENTIVE_SLABS_MAX,
  TARGET_METRICS,
} from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { monthOf, monthParts } from '../../screens/stock-valuation';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** How many years ahead a rule's month may be chosen, this year included. */
const YEARS_AHEAD = 3;

/** A percentage as typed: up to four digits and two decimals, at most the contract's limit. */
function percentFromTyped(typed: string): string | undefined {
  const value = typed.trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(value)) return undefined;
  return Number(value) <= INCENTIVE_SLAB_PCT_MAX ? value : undefined;
}

/** A percentage with no trailing zeros, as people write it: `80`, `112.5`. */
const percentText = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/, '') : value;

/**
 * `/hr/incentive-rules` (`hr.incentive.manage`): a company's rules per role and measure with their
 * slabs, every version newest first; publish a version from a month, and stop a rule.
 */
export function IncentiveRulesScreen({
  entityId,
  companies,
  rules,
  roleNames,
  monthNames,
  currentMonth,
}: {
  entityId: number;
  companies: { id: number; name: string }[];
  rules: IncentiveRuleDto[];
  roleNames: Record<string, string>;
  /** January to December, as the catalogue names them. */
  monthNames: string[];
  /** This month in India, `2026-12`. */
  currentMonth: string;
}) {
  const t = useTranslations('incentives');
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const [stopping, setStopping] = useState<IncentiveRuleDto | undefined>();
  const monthLabel = (month: string) => {
    const { year, month: mon } = monthParts(month);
    return `${monthNames[mon - 1] ?? month} ${String(year)}`;
  };
  // The newest version of each role and measure, which a stop applies to.
  const newest = new Set<string>();
  const seen = new Set<string>();
  for (const r of rules) {
    const key = `${r.roleKey}/${r.metric}`;
    if (!seen.has(key)) {
      seen.add(key);
      if (!r.archived) newest.add(r.id);
    }
  }

  const columns: DataGridColumn<IncentiveRuleDto>[] = [
    {
      id: 'role',
      header: t('rules.columns.role'),
      primary: true,
      cell: (r) => roleNames[r.roleKey] ?? r.roleKey,
    },
    { id: 'metric', header: t('rules.columns.metric'), cell: (r) => t(`metric.${r.metric}`) },
    {
      id: 'mode',
      header: t('rules.columns.mode'),
      cell: (r) => (r.mode === null ? t('rules.stopped') : t(`rules.mode.${r.mode}`)),
    },
    {
      id: 'release',
      header: t('rules.columns.release'),
      cell: (r) => (r.releaseOn === null ? '' : t(`rules.release.${r.releaseOn}`)),
    },
    { id: 'from', header: t('rules.columns.from'), cell: (r) => monthLabel(r.effectiveFrom) },
    { id: 'version', header: t('rules.columns.version'), numeric: true, cell: (r) => r.version },
    {
      id: 'slabs',
      header: t('rules.columns.slabs'),
      cell: (r) => (
        <ul className="flex flex-col gap-1">
          {r.slabs.map((s) => (
            <li key={s.fromPct}>
              {t('rules.slab', { pct: percentText(s.fromPct), rate: formatRupees(s.perUnit) })}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('rules.stop')}</span>,
      cell: (r) =>
        newest.has(r.id) ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setStopping(r);
            }}
          >
            {t('rules.stop')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {companies.length > 1 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="incentive-rules-company" label={t('company')}>
            <Select
              defaultValue={String(entityId)}
              onChange={(e) => {
                router.push(`/hr/incentive-rules?company=${e.target.value}` as Route);
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
      <div>
        <Button
          onClick={() => {
            setPublishing(true);
          }}
        >
          {t('rules.newRule')}
        </Button>
      </div>
      <DataGrid
        caption={t('rules.caption')}
        columns={columns}
        rows={rules}
        rowKey={(r) => r.id}
        empty={<EmptyState message={t('rules.empty')} />}
      />
      {publishing ? (
        <PublishDialog
          entityId={entityId}
          roleNames={roleNames}
          monthNames={monthNames}
          currentMonth={currentMonth}
          onClose={() => {
            setPublishing(false);
          }}
        />
      ) : null}
      {stopping === undefined ? null : (
        <StopDialog
          rule={stopping}
          monthNames={monthNames}
          currentMonth={currentMonth}
          onClose={() => {
            setStopping(undefined);
          }}
        />
      )}
    </div>
  );
}

/** The month and year a rule starts from: this month or a later one. */
function MonthYear({
  id,
  monthNames,
  currentMonth,
  error,
}: {
  id: string;
  monthNames: string[];
  currentMonth: string;
  error: ReactNode;
}) {
  const t = useTranslations('incentives');
  const now = monthParts(currentMonth);
  return (
    <>
      <Field id={`${id}-month`} label={t('rules.fromMonth')} error={error}>
        <Select name="month" defaultValue={String(now.month)}>
          {monthNames.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${id}-year`} label={t('rules.fromYear')}>
        <Select name="year" defaultValue={String(now.year)}>
          {Array.from({ length: YEARS_AHEAD }, (_, i) => now.year + i).map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

interface SlabRow {
  id: number;
  fromPct: string;
  perUnit: string;
}

function PublishDialog({
  entityId,
  roleNames,
  monthNames,
  currentMonth,
  onClose,
}: {
  entityId: number;
  roleNames: Record<string, string>;
  monthNames: string[];
  currentMonth: string;
  onClose: () => void;
}) {
  const t = useTranslations('incentives');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(publishIncentiveRule);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'roleKey',
    'metric',
    'mode',
    'releaseOn',
    'effectiveFrom',
    'slabs',
  ]);
  const [rows, setRows] = useState<SlabRow[]>([{ id: 1, fromPct: '', perUnit: '' }]);
  const [nextId, setNextId] = useState(2);
  const [problem, setProblem] = useState<'month' | 'release' | 'slabs' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const metric = formText(form, 'metric') as TargetMetric;
    const releaseOn = formText(form, 'releaseOn') as IncentiveRelease;
    const effectiveFrom = monthOf(Number(formText(form, 'year')), Number(formText(form, 'month')));
    const slabs = rows.map((r) => ({
      fromPct: percentFromTyped(r.fromPct),
      perUnit: moneyFromTyped(r.perUnit),
    }));
    if (effectiveFrom < currentMonth) {
      setProblem('month');
      return;
    }
    if (
      releaseOn === 'order_paid' &&
      !(INCENTIVE_ORDER_METRICS as readonly string[]).includes(metric)
    ) {
      setProblem('release');
      return;
    }
    const starts = slabs.map((s) => (s.fromPct === undefined ? NaN : Number(s.fromPct)));
    if (
      slabs.some((s) => s.fromPct === undefined || s.perUnit === undefined) ||
      new Set(starts).size !== starts.length
    ) {
      setProblem('slabs');
      return;
    }
    setProblem(undefined);
    run(
      {
        entityId,
        roleKey: formText(form, 'roleKey') as StaffRoleKey,
        metric,
        mode: formText(form, 'mode') as IncentiveMode,
        releaseOn,
        effectiveFrom,
        slabs: slabs.map((s) => ({ fromPct: s.fromPct ?? '', perUnit: s.perUnit ?? '' })),
      },
      () => {
        toast.success(t('rules.publishDone'));
        onClose();
        router.refresh();
      },
    );
  }

  function change(id: number, patch: Partial<SlabRow>) {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('rules.publishTitle')}</DialogTitle>
            <DialogDescription>{t('rules.publishIntro')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="rule-role" label={t('rules.role')} error={fieldError('roleKey')}>
              <Select name="roleKey" defaultValue="tele_caller_lc">
                {INCENTIVE_ROLE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {roleNames[key] ?? key}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="rule-metric" label={t('rules.metric')} error={fieldError('metric')}>
              <Select name="metric" defaultValue="orders">
                {TARGET_METRICS.map((metric) => (
                  <option key={metric} value={metric}>
                    {t(`metric.${metric}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="rule-mode" label={t('rules.modeLabel')} error={fieldError('mode')}>
              <Select name="mode" defaultValue="flat">
                {INCENTIVE_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`rules.mode.${mode}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="rule-release"
              label={t('rules.releaseOn')}
              error={problem === 'release' ? t('rules.releaseMetric') : fieldError('releaseOn')}
            >
              <Select name="releaseOn" defaultValue="order_paid">
                {INCENTIVE_RELEASES.map((release) => (
                  <option key={release} value={release}>
                    {t(`rules.release.${release}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <MonthYear
              id="rule-from"
              monthNames={monthNames}
              currentMonth={currentMonth}
              error={problem === 'month' ? t('rules.monthPast') : fieldError('effectiveFrom')}
            />
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="text-h3">{t('rules.slabs')}</legend>
            <ol className="flex flex-col gap-3">
              {rows.map((row, index) => (
                <li key={row.id} className="grid gap-3 sm:grid-cols-2">
                  <Field id={`slab-${String(row.id)}-from`} label={t('rules.slabFrom')}>
                    <Input
                      value={row.fromPct}
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={7}
                      required
                      onChange={(e) => {
                        change(row.id, { fromPct: e.target.value });
                      }}
                    />
                  </Field>
                  <Field
                    id={`slab-${String(row.id)}-rate`}
                    label={t('rules.slabRate')}
                    actions={
                      rows.length > 1 ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={t('rules.removeNamed', { number: index + 1 })}
                          onClick={() => {
                            setRows((current) => current.filter((r) => r.id !== row.id));
                          }}
                        >
                          {t('rules.remove')}
                        </Button>
                      ) : undefined
                    }
                  >
                    <Input
                      value={row.perUnit}
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={20}
                      required
                      onChange={(e) => {
                        change(row.id, { perUnit: e.target.value });
                      }}
                    />
                  </Field>
                </li>
              ))}
            </ol>
            {rows.length < INCENTIVE_SLABS_MAX ? (
              <Button
                variant="secondary"
                className="self-start"
                onClick={() => {
                  setRows((current) => [...current, { id: nextId, fromPct: '', perUnit: '' }]);
                  setNextId((n) => n + 1);
                }}
              >
                {t('rules.addSlab')}
              </Button>
            ) : null}
            {problem === 'slabs' ? (
              <p role="alert" className="text-danger">
                {t('rules.slabsInvalid')}
              </p>
            ) : (
              fieldError('slabs')
            )}
          </fieldset>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('rules.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StopDialog({
  rule,
  monthNames,
  currentMonth,
  onClose,
}: {
  rule: IncentiveRuleDto;
  monthNames: string[];
  currentMonth: string;
  onClose: () => void;
}) {
  const t = useTranslations('incentives');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(archiveIncentiveRule);
  const { fieldError, formFailure } = useFieldFailure(failure, ['effectiveFrom']);
  const [past, setPast] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const effectiveFrom = monthOf(Number(formText(form, 'year')), Number(formText(form, 'month')));
    if (effectiveFrom < currentMonth) {
      setPast(true);
      return;
    }
    setPast(false);
    run(
      { entityId: rule.entityId, roleKey: rule.roleKey, metric: rule.metric, effectiveFrom },
      () => {
        toast.success(t('rules.stopDone'));
        onClose();
        router.refresh();
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('rules.stopTitle')}</DialogTitle>
            <DialogDescription>{t('rules.stopIntro')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <MonthYear
              id="rule-stop"
              monthNames={monthNames}
              currentMonth={currentMonth}
              error={past ? t('rules.monthPast') : fieldError('effectiveFrom')}
            />
          </div>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('rules.stopSubmit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
