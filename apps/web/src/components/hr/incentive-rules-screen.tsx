'use client';

import type { IncentiveRuleDto } from '@shakti/contracts';
import { Button, EmptyState, Select, StatusBadge, toast, useFocusTargets } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon } from '@shakti/ui/icons';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { archiveIncentiveRule, unstopIncentiveRule } from '../../actions/incentives';
import { useErrorWords } from '../../i18n/use-error-words';
import { monthName } from '../../screens/calendar-days';
import { formatRupees } from '../../screens/format';
import {
  effectFrom,
  inOrder,
  newRuleHref,
  rulesHref,
  type RuleEffects,
} from '../../screens/incentive-rules';
import type { RuleOfMeasure } from '../../screens/rule-effects';
import type { SettingCompany } from '../../screens/setting-company';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { FailureMessage } from '../screens/failure';
import { Page } from '../shell/page';
import { RuleInWords } from './incentive-rule-words';
import { CompanyTabs } from './setting-parts';

/** Several in one sentence: "₹300.00 and ₹450.00". */
const all = new Intl.ListFormat('en-IN');

const placeOf = (roleKey: string, metric: string) => `${roleKey} ${metric}`;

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
  const [asked, setAsked] = useState<{
    roleKey: RulesOfRole['roleKey'];
    metric: RuleOfMeasure['metric'];
    name: string;
  }>();
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [month, setMonth] = useState(thisMonth);
  const stop = useCommand(archiveIncentiveRule, String(opening));
  const words = useErrorWords(stop.failure?.error);
  const goOn = useCommand(unstopIncentiveRule);
  // The question tells of the rules as they are, which another may change while it is open.
  const askedRole = roles.find((role) => role.roleKey === asked?.roleKey);
  const askedRule = askedRole?.measures.find((measure) => measure.metric === asked?.metric);

  /** Another may have changed the rules; with no signal the page stays as it is. */
  function readAgain({ error }: CommandFailure) {
    if (error !== 'connection_lost') router.refresh();
  }

  const never =
    asked === undefined
      ? []
      : (effectFrom(effects, asked.roleKey, asked.metric, month)?.neverBegin ?? []);

  /** Takes back a stop still to come, with every rule that stood before it. */
  function doNotStop(role: RulesOfRole, { metric, newest, back }: RuleOfMeasure) {
    const one = t(`one.${metric}`);
    const rules = back.map(({ rule, from }) =>
      rule.archived
        ? t('backStops', { month: monthName(from) })
        : t(rule.effectiveFrom < from ? 'backGoesOn' : 'backComes', {
            amounts: all.format(inOrder(rule.slabs).map((slab) => formatRupees(slab.perUnit))),
            one,
            month: monthName(from),
          }),
    );
    goOn.run(
      { entityId: company.id, roleKey: role.roleKey, metric, expectedVersion: newest },
      () => {
        toast.success(t('goesOn', { rules: all.format(rules) }));
        router.refresh();
      },
      { subject: `${placeOf(role.roleKey, metric)} ${String(newest)}`, onFailed: readAgain },
    );
  }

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
          <FailureMessage failure={goOn.failure} />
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
                      moreRef={places.ref(placeOf(role.roleKey, measure.metric))}
                      onStop={() => {
                        setAsked({ roleKey: role.roleKey, metric: measure.metric, name: role.name });
                        // A rule that has not begun can stop in the month it would have, or before.
                        setMonth(thisMonth);
                        setOpening((n) => n + 1);
                        setOpen(true);
                      }}
                      onDoNotStop={() => {
                        doNotStop(role, measure);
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
        onOpenChange={setOpen}
        title={
          asked === undefined
            ? ''
            : t('stopTitle', { role: asked.name, many: t(`many.${asked.metric}`) })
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
          if (asked === undefined || askedRule === undefined) return;
          stop.run(
            {
              entityId: company.id,
              roleKey: asked.roleKey,
              metric: asked.metric,
              effectiveFrom: month,
              expectedVersion: askedRule.newest,
            },
            () => {
              setOpen(false);
              toast.success(t('stopDone'));
              router.refresh();
            },
            { onFailed: readAgain },
          );
        }}
        returnFocusTo={() =>
          asked === undefined
            ? [main.current]
            : [places.get(placeOf(asked.roleKey, asked.metric)), main.current]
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
  onDoNotStop,
}: {
  role: RulesOfRole;
  measure: RuleOfMeasure;
  changeHref: (rule: IncentiveRuleDto) => ReturnType<typeof newRuleHref>;
  moreRef: Ref<HTMLButtonElement>;
  onStop: () => void;
  onDoNotStop: () => void;
}) {
  const t = useTranslations('incentives.rules');
  const metrics = useTranslations('incentives.metric');
  const common = useTranslations('common');
  const { inForce, coming, earlier, neverBegan } = measure;
  const paying = [inForce, ...coming].find((rule) => rule !== null && !rule.archived);
  // A rule stops once: with its stop still to come, More takes that back in the place of Stop.
  const items: MoreItem[] =
    measure.mayStop
      ? [{ id: 'stop', label: t('stop'), onSelect: onStop }]
      : measure.back.length === 0
        ? []
        : [
            {
              id: 'doNotStop',
              label: t('doNotStop'),
              onSelect: onDoNotStop,
            },
          ];
  const name = t('rowName', { metric: metrics(measure.metric), role: role.name });
  const before = [
    ...earlier.map((rule) => ({ rule, never: undefined })),
    ...neverBegan.map(({ rule, cameBack }) => ({ rule, never: cameBack ? 'cameBack' : 'replaced' })),
  ].sort((a, b) => b.rule.version - a.rule.version);
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <h3 className="text-body min-w-0 flex-1 basis-40 font-semibold">
          {metrics(measure.metric)}
        </h3>
        {paying == null && items.length === 0 ? null : (
          // At twice the text on a small phone the two stand under each other.
          <span className="inline-flex flex-wrap items-center gap-2">
            {paying == null ? null : (
              <Button asChild variant="secondary">
                <Link
                  href={changeHref(paying)}
                  aria-label={t('changeLabel', {
                    metric: metrics(measure.metric),
                    role: role.name,
                  })}
                >
                  {t('change')}
                </Link>
              </Button>
            )}
            <MoreMenu
              buttonRef={moreRef}
              label={common('rowActions', { name })}
              failed={common('openFailed')}
              items={items}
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
            {before.map(({ rule, never }) => (
              <li key={rule.id}>
                <Version
                  rule={rule}
                  badge={
                    never === undefined ? null : <span className="font-medium">{t(never)}</span>
                  }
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
