'use client';

import type { AgentSettingsDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { setVoiceStop } from '../../actions/voice';
import { formatRupees } from '../../screens/format';
import { AskButton } from '../integrations/ask';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Talk to Shakti on the assistants' page: what talks cost today and this month at the level being
 * viewed, beside the assistants and outside their totals, and the group's stop. An Executive sets
 * it while viewing every company; everyone else reads where it stands. The stop asks first; new
 * talks stop at once, and one under way ends at its own limit.
 */
export function VoiceSpendSection({
  voice,
  atGroup,
  canStop,
  canChooseAll,
}: {
  voice: AgentSettingsDto['voice'];
  /** Every company is being viewed, as the switch needs. */
  atGroup: boolean;
  /** Holds `admin.flags.write` (the Executive). */
  canStop: boolean;
  /** Works in several companies and views one, so choosing All companies is open to them. */
  canChooseAll: boolean;
}) {
  const t = useTranslations('agents.voice');
  const router = useRouter();
  const start = useCommand(setVoiceStop);
  const offered = canStop && atGroup;
  return (
    <Section title={t('heading')}>
      {/* data-dynamic: the spend changes with every talk, so screenshots mask it. */}
      <p data-dynamic className="text-text-muted">
        {t('spend', {
          today: formatRupees(voice.today),
          talksToday: voice.talksToday,
          month: formatRupees(voice.monthToDate),
          talksMonth: voice.talksMonthToDate,
        })}
      </p>
      {atGroup ? null : <p className="text-text-muted">{t('acrossCompanies')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <p role="status">{t(voice.stopped ? 'stopped' : 'running')}</p>
        {!offered ? null : voice.stopped ? (
          <Button
            variant="secondary"
            pending={start.pending}
            onClick={() => {
              start.run({ stopped: false }, () => {
                toast.success(t('runningToast'));
                router.refresh();
              });
            }}
          >
            {t('letRun')}
          </Button>
        ) : (
          <AskButton
            serious
            title={t('stopTitle')}
            detail={t('stopDetail')}
            confirmLabel={t('stop')}
            action={setVoiceStop}
            input={{ stopped: true }}
            done={t('stoppedToast')}
          >
            {t('stop')}
          </AskButton>
        )}
      </div>
      {offered ? null : (
        <p className="text-text-muted">
          {t(!canStop ? 'readOnly' : canChooseAll ? 'chooseAll' : 'askExecutive')}
        </p>
      )}
      <FailureMessage failure={start.failure} />
    </Section>
  );
}
