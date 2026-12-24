import type { AgentSettingDto, AgentSettingsDto, AgentSpendSummaryDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures, type FigureComparison } from '@shakti/ui/figure';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { actionTypeName, formatShare, moneyFromPaise } from '../../screens/agents';
import { assistantHref, AUTONOMY_TONE, decisionsOf, standingOf } from '../../screens/assistants';
import { AGENT_AUTONOMY_LEVELS, agentNameKey } from '../../screens/contract-values';
import { formatCount, formatRupees } from '../../screens/format';
import { firstFailure } from '../../screens/result';
import { FailedRead } from '../integrations/failed-read';
import { VoiceSpendSection } from './voice-spend-section';

/** How many earned rights stand as bands of their own; the others are under a fold. */
const EARNED_SHOWN = 2;

/**
 * The assistants at a glance: whether they are stopped, what has earned the right to act on its
 * own, what they spend, and one row for each with the way to its own page.
 */
export async function AssistantsOverview({
  settings,
  spend,
  asked,
  company,
  companies,
  connected,
  start,
  canSetAutonomy,
  canSignOff,
  canStopVoice,
  canChooseAll,
}: {
  settings: AgentSettingsDto;
  spend: ActionResult<AgentSpendSummaryDto>;
  /** The company the address names, which each row's link keeps. */
  asked: number | undefined;
  company: string | undefined;
  companies: Record<number, string>;
  /** The AI service has its key, so the assistants can work at all. */
  connected: boolean;
  /** The button that lets them all work again, for whoever may press it here. */
  start: ReactNode;
  canSetAutonomy: boolean;
  canSignOff: boolean;
  canStopVoice: boolean;
  canChooseAll: boolean;
}) {
  const t = await getTranslations('assistants');
  const agents = await getTranslations('agents');
  const name = (agent: AgentSettingDto['agent']) => agents(`names.${agentNameKey(agent)}`);
  const kind = (type: string) => {
    const key = actionTypeName(type);
    return key === undefined ? type : agents(`actionTypes.${key}`);
  };
  const { promotionRule: rule } = settings;
  // Nothing at this level is switched off, and yet none may work: the group's switches stop them.
  const stoppedAbove =
    settings.entityId !== null &&
    settings.allEnabled &&
    settings.agents.every((a) => a.enabled && a.stopped);
  const allCompanies = settings.entityId === null && !settings.coversGroup;
  const earned = (e: AgentSettingsDto['earned'][number], place: number) => (
    <WaitBand
      key={`${String(e.entityId)} ${e.agent} ${e.actionType}`}
      tone={canSignOff ? 'you' : 'others'}
      title={t('earned', { agent: name(e.agent), action: kind(e.actionType) })}
      detail={t('earnedDetail', {
        company: companies[e.entityId] ?? '',
        unedited: formatCount(e.unedited),
        decided: formatCount(e.decided),
        days: formatCount(rule.windowDays),
      })}
      {...(canSignOff
        ? {
            action: (
              <Button asChild variant={place === 0 ? 'primary' : 'secondary'}>
                <Link href={assistantHref(e.agent, { view: 'record', company: e.entityId })}>
                  {t('seeRecord')}
                </Link>
              </Button>
            ),
          }
        : { who: t('executiveDecides') })}
    />
  );
  return (
    <div className="flex flex-col gap-6">
      {connected ? null : <NoticeBand tone="plain" title={t('notConnected')} />}
      {settings.allEnabled ? null : (
        <WaitBand
          tone="you"
          title={company === undefined ? t('stoppedGroup') : t('stoppedCompany', { company })}
          detail={t('stoppedDetail')}
          {...(start === undefined ? {} : { action: start })}
        />
      )}
      {stoppedAbove ? (
        <WaitBand
          tone="others"
          title={t('stoppedAbove')}
          detail={t('stoppedAboveDetail')}
          who={t(canChooseAll ? 'chooseAll' : 'askExecutive')}
        />
      ) : null}
      {settings.earned.slice(0, EARNED_SHOWN).map(earned)}
      {settings.earned.length <= EARNED_SHOWN ? null : (
        <Fold title={t('earnedMore', { count: settings.earned.length - EARNED_SHOWN })}>
          <div className="flex flex-col gap-3">
            {settings.earned.slice(EARNED_SHOWN).map((e) => earned(e, 1))}
          </div>
        </Fold>
      )}
      {spend.ok ? (
        <SpendFigures spend={spend.data} />
      ) : (
        <FailedRead failure={firstFailure(spend)} title={t('spendFailed')} />
      )}
      {allCompanies ? <p className="text-text-muted">{t('chooseOne')}</p> : null}
      <PlainTable
        caption={t('caption')}
        rows={settings.agents}
        rowKey={(a) => a.agent}
        columns={[
          {
            id: 'agent',
            header: t('columns.agent'),
            primary: true,
            cell: (a) => (
              <>
                <Link
                  className="hover:text-accent-text font-semibold"
                  href={assistantHref(a.agent, { company: asked })}
                >
                  {name(a.agent)}
                </Link>
                <span className="text-text-muted block">{t(`work.${agentNameKey(a.agent)}`)}</span>
              </>
            ),
          },
          { id: 'may', header: t('columns.may'), cell: (a) => <Standing setting={a} /> },
          {
            id: 'spent',
            header: t('columns.spent'),
            align: 'end',
            numeric: true,
            // data-dynamic: today's spend changes with every run, so screenshots mask it.
            cell: (a) => (
              <span data-dynamic>
                {formatRupees(moneyFromPaise(a.spentTodayPaise))}
                <DayLimit setting={a} />
              </span>
            ),
          },
          {
            id: 'agreed',
            header: t('columns.agreed', { days: formatCount(rule.windowDays) }),
            align: 'end',
            cell: (a) => <Agreed setting={a} />,
          },
        ]}
      />
      <Fold title={t('words.title')}>
        <Facts
          layout="stacked"
          items={AGENT_AUTONOMY_LEVELS.map((level) => ({
            id: level,
            label: agents(`autonomy.${level}`),
            value: t(`words.${level}`),
          }))}
        />
      </Fold>
      <VoiceSpendSection
        voice={settings.voice}
        atGroup={settings.entityId === null && settings.coversGroup}
        canStop={canStopVoice}
        canChooseAll={canChooseAll}
      />
      {canSetAutonomy ? null : <p className="text-text-muted">{t('readOnly')}</p>}
    </div>
  );
}

async function SpendFigures({ spend }: { spend: AgentSpendSummaryDto }) {
  const t = await getTranslations('assistants.spend');
  const paise = (money: string) => Math.round(Number(money) * 100);
  const more = paise(spend.monthToDate) - paise(spend.lastMonthToSameDay);
  const amount = formatRupees(moneyFromPaise(Math.abs(more)));
  const comparison: FigureComparison =
    more === 0
      ? { sense: 'same', text: t('same') }
      : more > 0
        ? { sense: 'same', went: 'up', text: t('more', { amount }) }
        : { sense: 'same', went: 'down', text: t('less', { amount }) };
  return (
    // data-dynamic: the spend changes with every run, so screenshots mask it.
    <div data-dynamic>
      <Figures>
        <Figure
          label={t('today')}
          value={formatRupees(spend.today)}
          comparison={{
            sense: 'same',
            text:
              spend.dailyLimit === null
                ? t('noLimit')
                : t('ofLimit', { limit: formatRupees(spend.dailyLimit) }),
          }}
        />
        <Figure
          label={t('month')}
          value={formatRupees(spend.monthToDate)}
          comparison={comparison}
        />
      </Figures>
    </div>
  );
}

/** What it may do in a word; the furthest its kinds of work go, and how many stay below that. */
async function Standing({ setting }: { setting: AgentSettingDto }) {
  const t = await getTranslations('assistants');
  const agents = await getTranslations('agents');
  const standing = standingOf(setting);
  if (standing.state === 'stopped') {
    return <StatusBadge tone="danger">{t('stopped')}</StatusBadge>;
  }
  if (standing.state === 'no_limit') {
    return <StatusBadge tone="warning">{t('offNoLimit')}</StatusBadge>;
  }
  if (standing.state === 'some_companies') {
    return (
      <StatusBadge tone="success">{t('inCompanies', { count: standing.companies })}</StatusBadge>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <StatusBadge tone={AUTONOMY_TONE[standing.level]}>
        {agents(`autonomy.${standing.level}`)}
      </StatusBadge>
      {standing.below === 0 ? null : (
        <span className="text-text-muted text-body-dense">
          {t('below', { count: standing.below })}
        </span>
      )}
    </span>
  );
}

/** The daily limit that holds here: the lower of the company's own and the group's. */
async function DayLimit({ setting }: { setting: AgentSettingDto }) {
  const t = await getTranslations('assistants');
  const limits = [setting.dailySpendCapPaise, setting.groupCapPaise].filter((l) => l !== null);
  if (limits.length === 0) return null;
  return (
    <span className="text-text-muted">
      {' '}
      {t('ofDay', { limit: formatRupees(moneyFromPaise(Math.min(...limits))) })}
    </span>
  );
}

async function Agreed({ setting }: { setting: AgentSettingDto }) {
  const t = await getTranslations('assistants');
  if (setting.agent === 'agent:chief') {
    return <span className="text-text-muted">{t('suggestsNothing')}</span>;
  }
  const { decided, unedited } = decisionsOf(setting);
  if (decided === 0) return <span className="text-text-muted">{t('noneDecided')}</span>;
  return (
    <span className="tabular-nums">
      {formatShare(unedited / decided)}{' '}
      <span className="text-text-muted">
        {t('agreedOf', { unedited: formatCount(unedited), decided: formatCount(decided) })}
      </span>
    </span>
  );
}
