import { VOICE_STOP_FLAG } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';

/**
 * Whether the group's stop switch for Talk to Shakti is on, for a screen to say so before a start.
 * What decides is `app.voice_session_open()`, which reads the same row at every start.
 */
export async function readVoiceStopped(ctx: Pick<RequestContext, 'tx'>): Promise<boolean> {
  const f = schema.featureFlags;
  const [row] = await ctx.tx
    .select({ enabled: f.enabled })
    .from(f)
    .where(and(eq(f.key, VOICE_STOP_FLAG), isNull(f.entityId)))
    .limit(1);
  return row?.enabled ?? false;
}
