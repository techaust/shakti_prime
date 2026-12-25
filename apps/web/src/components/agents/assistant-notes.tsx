import type { AgentSettingDto, AgentSettingsDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { agentNameKey } from '../../screens/contract-values';
import { notWorkingIn, standingOf, unansweredIn } from '../../screens/assistants';
import { StartAssistant } from './assistant-asks';
import { NotWorkingIn } from './assistant-standing';

/**
 * What one assistant's page says before its settings: that it does no work, why, and who can change
 * that. Only the nearest reason stands here, since the others hold nothing back once it is gone.
 */
export async function AssistantNotes({
  setting,
  settings,
  company,
  connected,
  names,
  mayStop,
  canSetAutonomy,
  canChooseAll,
}: {
  setting: AgentSettingDto;
  settings: AgentSettingsDto;
  company: string | undefined;
  connected: boolean;
  /** The companies the person works in, by id. */
  names: Readonly<Record<number, string>>;
  /** The person may stop and start it at this level. */
  mayStop: boolean;
  canSetAutonomy: boolean;
  canChooseAll: boolean;
}) {
  const t = await getTranslations('systems.assistant');
  const page = await getTranslations('assistants');
  const agent = (await getTranslations('agents.names'))(agentNameKey(setting.agent));
  if (!connected) return <NoticeBand tone="plain" title={page('notConnected')} />;
  if (!settings.allEnabled) {
    return (
      <WaitBand
        tone="you"
        title={company === undefined ? t('stoppedByAll') : t('stoppedByAllAt', { company })}
        detail={t('stoppedByAllDetail')}
        action={
          <Link
            className="text-accent-text font-medium underline underline-offset-4"
            href="/admin/agents"
          >
            {t('openAssistants')}
          </Link>
        }
      />
    );
  }
  if (!setting.enabled) {
    return (
      <WaitBand
        tone="you"
        title={
          company === undefined
            ? t('stoppedHere', { agent })
            : t('stoppedHereAt', { agent, company })
        }
        detail={t('stoppedHereDetail')}
        {...(mayStop
          ? {
              action: (
                <StartAssistant
                  agent={setting.agent}
                  entityId={settings.entityId}
                  company={company}
                />
              ),
            }
          : { who: page(canChooseAll ? 'chooseAll' : 'askExecutive') })}
      />
    );
  }
  if (setting.stopped) {
    return (
      <WaitBand
        tone="others"
        title={t('stoppedGroup', { agent })}
        detail={t('stoppedGroupDetail')}
      />
    );
  }
  const standing = standingOf(setting, connected);
  // Viewing every company: it works in some, or in none for reasons that differ.
  if (settings.entityId === null && notWorkingIn(setting).length > 0) {
    return (
      <NoticeBand
        tone="plain"
        title={t('notEverywhere')}
        detail={<NotWorkingIn setting={setting} companies={names} />}
      />
    );
  }
  if (standing.state !== 'off') {
    return unansweredIn(setting) === null ? null : (
      <NoticeBand
        tone="plain"
        title={t('someUnanswered')}
        detail={<NotWorkingIn setting={setting} companies={names} />}
      />
    );
  }
  if (standing.why === 'group_limit_spent') {
    const mine = canSetAutonomy && settings.entityId === null;
    return (
      <WaitBand
        tone={mine ? 'you' : 'others'}
        title={t('groupLimitSpent')}
        detail={t(mine ? 'limitSpentDetail' : 'groupLimitSpentDetail')}
      />
    );
  }
  if (standing.why === 'limit_spent') {
    return (
      <WaitBand
        tone={canSetAutonomy ? 'you' : 'others'}
        title={t('limitSpent')}
        detail={t('limitSpentDetail')}
        {...(canSetAutonomy ? {} : { who: t('noLimitAsk') })}
      />
    );
  }
  if (standing.why === 'service_down') {
    return (
      <WaitBand
        tone="others"
        title={t('serviceDown')}
        detail={t('serviceDownDetail')}
        who={t('serviceDownWho')}
      />
    );
  }
  if (standing.why === 'no_limit') {
    return (
      <WaitBand
        tone={canSetAutonomy ? 'you' : 'others'}
        title={t('noLimit')}
        {...(canSetAutonomy
          ? { detail: t(company === undefined ? 'noLimitDetailGroup' : 'noLimitDetail') }
          : { who: t('noLimitAsk') })}
      />
    );
  }
  return null;
}
