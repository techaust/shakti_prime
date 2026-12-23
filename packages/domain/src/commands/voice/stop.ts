import { DomainError, SetVoiceStopInput, VOICE_STOP_FLAG, VoiceStopDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { readVoiceStopped } from '../../queries/voice/stop';
import { setFeatureFlag } from '../admin/set-feature-flag';

/**
 * `voice.stop.set` (`admin.flags.write`, the Executive's): stops every new talk with Shakti in the
 * group, or lets them start again, through the group's row of the feature flag `voice.stopped`.
 * `app.voice_session_open()` reads it at every start, whatever the screen showed; a talk under way
 * ends at its own limit. A setting of the whole group needs a request for every company, as the
 * agents' group switch does. Audited as itself, once, instead of as the flag's change.
 */
export const setVoiceStop = defineCommand({
  name: 'voice.stop.set',
  permission: 'admin.flags.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetVoiceStopInput,
  output: VoiceStopDto,
  auditFields: ['voiceStopped'],
  async handler(ctx, input) {
    const covered = (await ctx.tx.execute(
      sql`select app.request_covers_group() as ok`,
    )) as unknown as { ok: boolean }[];
    if (covered[0]?.ok !== true) {
      throw new DomainError('forbidden', 'a setting for every company needs every company', {
        reason: 'agents_need_all_companies',
      });
    }
    const before = await readVoiceStopped(ctx);
    const flag = await ctx.run(
      setFeatureFlag,
      { key: VOICE_STOP_FLAG, entityId: null, enabled: input.stopped },
      { auditedByCaller: true },
    );
    ctx.audit({
      aggregateType: 'feature_flag',
      aggregateId: flag.id,
      entityId: null,
      before: { voiceStopped: before },
      after: { voiceStopped: flag.enabled },
    });
    return { stopped: flag.enabled, updatedAt: flag.updatedAt };
  },
});
