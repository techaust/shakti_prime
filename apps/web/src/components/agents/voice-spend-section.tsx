'use client';

import type { AgentSettingsDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { setVoiceStop } from '../../actions/voice';
import { formatRupees } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Talk to Shakti on Admin › Agents: what talks cost today and this month at the level being viewed,
 * beside the agents and outside their totals, and the group's stop switch. An Executive sets it
 * while viewing every company; everyone else reads where it stands. New talks stop at once; one
 * under way ends at its own limit.
 */
export function VoiceSpendSection({
  voice,
  atGroup,
  canStop,
  onChanged,
}: {
  voice: AgentSettingsDto['voice'];
  /** Every company is being viewed, as the switch needs. */
  atGroup: boolean;
  /** Holds `admin.flags.write` (the Executive). */
  canStop: boolean;
  onChanged: (message: string) => void;
}) {
  const t = useTranslations('agents.voice');
  const stop = useCommand(setVoiceStop);
  return (
    <section aria-labelledby="agents-voice" className="flex flex-col gap-3">
      <h2 id="agents-voice" className="text-h3">
        {t('heading')}
      </h2>
      {/* data-dynamic: the spend changes with every talk, so screenshots mask it. */}
      <p data-dynamic className="text-text-muted">
        {t('spend', {
          today: formatRupees(voice.today),
          talksToday: voice.talksToday,
          month: formatRupees(voice.monthToDate),
          talksMonth: voice.talksMonthToDate,
        })}
      </p>
      {atGroup ? null : <p className="text-text-muted text-sm">{t('acrossCompanies')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <p role="status">{t(voice.stopped ? 'stopped' : 'running')}</p>
        {canStop && atGroup ? (
          <Button
            variant={voice.stopped ? 'secondary' : 'danger'}
            disabled={stop.pending}
            onClick={() => {
              stop.run({ stopped: !voice.stopped }, (done) => {
                onChanged(t(done.stopped ? 'stoppedToast' : 'runningToast'));
              });
            }}
          >
            {t(voice.stopped ? 'letRun' : 'stop')}
          </Button>
        ) : null}
      </div>
      {canStop && atGroup ? null : (
        <p className="text-text-muted text-sm">{t(canStop ? 'chooseAll' : 'readOnly')}</p>
      )}
      <FailureMessage failure={stop.failure} />
    </section>
  );
}
