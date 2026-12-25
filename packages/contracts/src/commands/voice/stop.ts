import { z } from 'zod';
import type { FeatureFlagKey } from '../admin/feature-flags';

/**
 * The group's stop switch for Talk to Shakti: the group's row of `feature_flags` under this key.
 * On, no talk starts in any company (`app.voice_session_open()` reads it at every start); off or
 * never set, talks start as usual. A company's own row under this key changes nothing.
 */
export const VOICE_STOP_FLAG: FeatureFlagKey = 'voice.stopped';

/** `voice.stop.set`: stops every new talk in the group, or lets them start again. */
export const SetVoiceStopInput = z.object({ stopped: z.boolean() }).strict();
export type SetVoiceStopInput = z.infer<typeof SetVoiceStopInput>;

export const VoiceStopDto = z
  .object({ stopped: z.boolean(), updatedAt: z.iso.datetime() })
  .strict();
export type VoiceStopDto = z.infer<typeof VoiceStopDto>;
