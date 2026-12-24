import type { AgentSettingDto, AgentSettingsDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { agentNameKey } from '../../screens/contract-values';
import { standingOf } from '../../screens/assistants';
import { StartAssistant } from './assistant-asks';

/**
 * What one assistant's page says before its settings: that it does no work, why, and who can change
 * that. Only the nearest reason stands here, since the others hold nothing back once it is gone.
 */
export async function AssistantNotes({
  setting,
  settings,
  company,
  connected,
  mayStop,
  canSetAutonomy,
  canChooseAll,
}: {
  setting: AgentSettingDto;
  settings: AgentSettingsDto;
  company: string | undefined;
  connected: boolean;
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
  if (standingOf(setting).state === 'no_limit') {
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
