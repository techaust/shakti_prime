'use client';

import type { IncentiveRuleDto } from '@shakti/contracts';
import { Button, EmptyState, Select, StatusBadge, toast, useFocusTargets } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon } from '@shakti/ui/icons';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { archiveIncentiveRule } from '../../actions/incentives';
import { useErrorWords } from '../../i18n/use-error-words';
import { monthName } from '../../screens/calendar-days';
import {
  effectFrom,
  newRuleHref,
  rulesHref,
  type RuleEffects,
} from '../../screens/incentive-rules';
import type { SettingCompany } from '../../screens/setting-company';
import { useCommand } from '../screens/use-command';
import { Page } from '../shell/page';
import { RuleInWords } from './incentive-rule-words';
import { CompanyTabs } from './setting-parts';

/** One measure of a role: what pays now, what comes, and what was before. */
export interface RuleOfMeasure {
  metric: IncentiveRuleDto['metric'];
  /** The version the month goes by, which may stop the rule. */
  inForce: IncentiveRuleDto | null;
  coming: readonly IncentiveRuleDto[];
  earlier: readonly IncentiveRuleDto[];
  neverBegan: readonly IncentiveRuleDto[];
}

export interface RulesOfRole {
  roleKey: IncentiveRuleDto['roleKey'];
  name: string;
  measures: readonly RuleOfMeasure[];
}

/** The companies whose rules there are to see, which stay in reach when a read fails. */
export function RuleTabs({
  companies,
  current,
}: {
  companies: readonly SettingCompany[];
  current: number;
}) {
  return <CompanyTabs companies={companies} current={current} hrefOf={rulesHref} />;
}

/**
 * HR › Incentive rules (`hr.incentive.manage`): what each role earns now, in words, then what
 * comes and, folded, what was before. A rule is never edited: a change is a new version, published
 * on a page of its own, and a stop is a version that pays nothing.
 */
export function IncentiveRulesScreen({
  company,
  companies,
  roles,
  effects,
  months,
  opensTargets,
}: {
  company: SettingCompany;
  companies: readonly SettingCompany[];
  roles: readonly RulesOfRole[];
  effects: RuleEffects;
  /** The months a rule can stop from, this one first. */
  months: readonly string[];
  /** The viewer may open the page the targets are set on. */
  opensTargets: boolean;
}) {
  const t = useTranslations('incentives.rules');
  const common = useTranslations('common');
  const router = useRouter();
  const places = useFocusTargets<string>();
  const main = useRef<HTMLAnchorElement>(null);
  const [thisMonth = ''] = months;
  const [asked, setAsked] = useState<{ role: RulesOfRole; measure: RuleOfMeasure }>();
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [month, setMonth] = useState(thisMonth);
  const stop = useCommand(archiveIncentiveRule, String(opening));
  const words = useErrorWords(stop.failure?.error);

  const placeOf = (role: RulesOfRole, measure: RuleOfMeasure) =>
    `${role.roleKey} ${measure.metric}`;
  const never =
    asked === undefined
      ? []
      : (effectFrom(effects, asked.role.roleKey, asked.measure.metric, month)?.neverBegin ?? []);

  const newRule = (
    <Button asChild>
      <Link ref={main} href={newRuleHref(company.id)}>
        <AddIcon aria-hidden />
        {t('newRule')}
      </Link>
    </Button>
  );
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={newRule}
      tabs={<RuleTabs companies={companies} current={company.id} />}
    >
      {roles.length === 0 ? (
        <EmptyState
          title={t('emptyTitle', { company: company.name })}
          message={t('empty')}
          action={
            <Button asChild variant="secondary">
              <Link href={newRuleHref(company.id)}>{t('newRule')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-7">
          <p className="text-text-muted">
            {t('noTarget')}{' '}
            {opensTargets ? (
              <Link
                href="/targets"
                className="text-accent-text font-medium underline underline-offset-4"
              >
                {t('openTargets')}
              </Link>
            ) : null}
          </p>
          {roles.map((role) => (
            <Section key={role.roleKey} title={role.name}>
              <ul className="border-border divide-border divide-y rounded-xl border">
                {role.measures.map((measure) => (
                  <li key={measure.metric} className="flex min-w-0 flex-col gap-3 p-4">
                    <MeasureRules
                      role={role}
                      measure={measure}
                      changeHref={(rule) => newRuleHref(company.id, rule.id)}
                      moreRef={places.ref(placeOf(role, measure))}
                      onStop={() => {
                        setAsked({ role, measure });
                        // A rule that has not begun can stop in the month it would have, or before.
                        setMonth(thisMonth);
                        setOpening((n) => n + 1);
                        setOpen(true);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          ))}
        </div>
      )}
      <Question
        open={open && asked !== undefined}
        onOpenChange={(next) => {
          setOpen(next);
          // Somebody else may have changed the rule; with no signal the page stays as it is.
          if (!next && stop.failure !== undefined && stop.failure.error !== 'connection_lost') {
            router.refresh();
          }
        }}
        title={
          asked === undefined
            ? ''
            : t('stopTitle', { role: asked.role.name, many: t(`many.${asked.measure.metric}`) })
        }
        detail={
          <span role="status">
            {[
              t('stopDetail', { month: monthName(month) }),
              // The rule of this month pays already; that it stops is what is asked.
              ...never
                .filter((rule) => rule.month !== thisMonth)
                .map((rule) =>
                  t(rule.stops ? 'effect.stopNever' : 'effect.ruleNever', {
                    month: monthName(rule.month),
                  }),
                ),
            ].join(' ')}
          </span>
        }
        field={{
          label: t('stopMonth'),
          control: (
            <Select
              value={month}
              onChange={(event) => {
                setMonth(event.currentTarget.value);
              }}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </Select>
          ),
        }}
        confirmLabel={t('stopSubmit')}
        keepLabel={t('stopKeep')}
        pending={stop.pending}
        error={
          stop.failure === undefined
            ? undefined
            : words(stop.failure.error, { reference: stop.failure.reference })
        }
        onConfirm={() => {
          if (asked === undefined) return;
          stop.run(
            {
              entityId: company.id,
              roleKey: asked.role.roleKey,
              metric: asked.measure.metric,
              effectiveFrom: month,
            },
            () => {
              setOpen(false);
              toast.success(t('stopDone'));
              router.refresh();
            },
          );
        }}
        returnFocusTo={() =>
          asked === undefined
            ? [main.current]
            : [places.get(placeOf(asked.role, asked.measure)), main.current]
        }
        failed={common('openFailed')}
      />
    </Page>
  );
}

/** One measure of a role, its rule in force first. */
function MeasureRules({
  role,
  measure,
  changeHref,
  moreRef,
  onStop,
}: {
  role: RulesOfRole;
  measure: RuleOfMeasure;
  changeHref: (rule: IncentiveRuleDto) => ReturnType<typeof newRuleHref>;
  moreRef: Ref<HTMLButtonElement>;
  onStop: () => void;
}) {
  const t = useTranslations('incentives.rules');
  const metrics = useTranslations('incentives.metric');
  const common = useTranslations('common');
  const { inForce, coming, earlier, neverBegan } = measure;
  const paying = [inForce, ...coming].find((rule) => rule !== null && !rule.archived);
  const name = t('rowName', { metric: metrics(measure.metric), role: role.name });
  const before = [
    ...earlier.map((rule) => ({ rule, began: true })),
    ...neverBegan.map((rule) => ({ rule, began: false })),
  ].sort((a, b) => b.rule.version - a.rule.version);
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <h3 className="text-body min-w-0 flex-1 basis-40 font-semibold">
          {metrics(measure.metric)}
        </h3>
        {paying === undefined || paying === null ? null : (
          <span className="inline-flex items-center gap-2">
            <Button asChild variant="secondary">
              <Link
                href={changeHref(paying)}
                aria-label={t('changeLabel', { metric: metrics(measure.metric), role: role.name })}
              >
                {t('change')}
              </Link>
            </Button>
            <MoreMenu
              buttonRef={moreRef}
              label={common('rowActions', { name })}
              failed={common('openFailed')}
              items={[{ id: 'stop', label: t('stop'), onSelect: onStop }]}
            />
          </span>
        )}
      </div>
      {inForce === null ? (
        <p className="text-text-muted">{t('notYet')}</p>
      ) : inForce.archived ? (
        <Version
          rule={inForce}
          badge={<StatusBadge tone="neutral">{t('stopped')}</StatusBadge>}
          since={t('stoppedSince', { month: monthName(inForce.effectiveFrom) })}
        />
      ) : (
        <Version
          rule={inForce}
          badge={<StatusBadge tone="success">{t('inForce')}</StatusBadge>}
          since={t('inForceSince', { month: monthName(inForce.effectiveFrom) })}
        />
      )}
      {coming.map((rule) => (
        <Version
          key={rule.id}
          rule={rule}
          badge={<StatusBadge tone="info">{t('coming')}</StatusBadge>}
          since={t(rule.archived ? 'stopFrom' : 'comingFrom', {
            month: monthName(rule.effectiveFrom),
          })}
        />
      ))}
      {before.length === 0 ? null : (
        <Fold title={t('earlier')} count={before.length}>
          <ul className="flex flex-col gap-4">
            {before.map(({ rule, began }) => (
              <li key={rule.id}>
                <Version
                  rule={rule}
                  badge={began ? null : <span className="font-medium">{t('replaced')}</span>}
                  since={t(rule.archived ? 'stopFor' : 'from', {
                    month: monthName(rule.effectiveFrom),
                  })}
                />
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
}

/** One version: where it stands, since or from when, and the rule itself in words. */
function Version({
  rule,
  badge,
  since,
}: {
  rule: IncentiveRuleDto;
  badge: ReactNode;
  since: string;
}) {
  const t = useTranslations('incentives.rules');
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {badge}
        <span className="text-text-muted">{since}</span>
      </p>
      {rule.archived || rule.mode === null || rule.releaseOn === null ? (
        <p>{t('stoppedDetail')}</p>
      ) : (
        <RuleInWords
          metric={rule.metric}
          mode={rule.mode}
          releaseOn={rule.releaseOn}
          slabs={rule.slabs}
        />
      )}
    </div>
  );
}
