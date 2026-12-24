import type { AgentCompanyDto, AgentSettingDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AUTONOMY_TONE, notWorkingIn, standingOf } from '../../screens/assistants';
import { momentValues } from '../date-time';

/** The colour of a company where it does no work, by why. */
const OFF_TONE = {
  stopped: 'danger',
  limit_spent: 'warning',
  service_down: 'danger',
  no_limit: 'warning',
} as const satisfies Record<Exclude<AgentCompanyDto['standing'], 'works'>, string>;

/**
 * Whether an assistant works, in one badge: green only while it works in every company viewed that
 * it may work in. `practises` and `working` are the words for one that does, where the page has
 * no room for how far it may go.
 */
export async function StandingBadge({
  setting,
  connected,
  words,
}: {
  setting: AgentSettingDto;
  /** The AI service has its key; without it nothing works, whatever is set. */
  connected: boolean;
  words?: { practises: string; working: string };
}) {
  const t = await getTranslations('assistants');
  const agents = await getTranslations('agents');
  const standing = standingOf(setting, connected);
  switch (standing.state) {
    case 'not_connected':
      return <StatusBadge tone="neutral">{t('offNotConnected')}</StatusBadge>;
    case 'off':
      return <StatusBadge tone={OFF_TONE[standing.why]}>{t(`off.${standing.why}`)}</StatusBadge>;
    case 'some_companies':
      return (
        <StatusBadge tone={standing.lost ? 'warning' : 'success'}>
          {t('inCompanies', { count: standing.companies })}
        </StatusBadge>
      );
    case 'works':
      if (words !== undefined) {
        return standing.level === 'shadow' ? (
          <StatusBadge tone="neutral">{words.practises}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{words.working}</StatusBadge>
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
}

/**
 * The companies where it does no work, and why: who stopped it and when, a limit spent, a service
 * that does not answer. One without a limit is named only beside others that have one.
 */
export async function NotWorkingIn({
  setting,
  companies,
}: {
  setting: AgentSettingDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = await getTranslations('assistants.offIn');
  const format = await getFormatter();
  const groups = notWorkingIn(setting);
  if (groups.length === 0) return null;
  return (
    <span className="text-text-muted flex flex-col gap-0.5">
      {groups.map(({ why, stop, entityIds }) => {
        const names = format.list(
          entityIds.map((id) => companies[id] ?? t('otherCompany')),
          { type: 'conjunction' },
        );
        const key = `${why} ${entityIds.join(' ')}`;
        if (why !== 'stopped') return <span key={key}>{t(why, { names })}</span>;
        const everywhere = entityIds.length === setting.companies.length;
        return (
          <span key={key}>
            {everywhere ? null : <>{t('stopped', { names })} </>}
            {stop?.at == null ? null : (
              <span data-dynamic>
                {stop.by === null
                  ? t.rich('since', momentValues(stop.at))
                  : t.rich('by', { person: stop.by, ...momentValues(stop.at) })}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
