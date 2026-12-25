import { ListVoiceCommandLinksInput, VoiceCommandLinkDto } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { createTask } from '../../commands/crm/tasks';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * What the caller's confirmed requests of Talk to Shakti made or changed, so each card can link to
 * it: the lead, its customer (whose page shows the lead) and the task made. Only the speaker's own,
 * in the request's companies; the customer only while the caller reads the lead.
 */
export async function listVoiceCommandLinks(
  ctx: Ctx,
  rawInput: unknown,
): Promise<VoiceCommandLinkDto[]> {
  const input = parseQueryInput(ListVoiceCommandLinksInput, rawInput, 'voice.commands.links');
  checkPermission(ctx.principal, 'voice.use', 'all');
  const v = schema.voiceCommands;
  const o = schema.opportunities;
  const rows = await ctx.tx
    .select({
      commandId: v.id,
      entityId: v.entityId,
      actionType: v.actionType,
      opportunityId: sql<string>`${v.inputJson} ->> 'opportunityId'`,
      accountId: o.accountId,
      resultId: v.resultId,
    })
    .from(v)
    .leftJoin(
      o,
      and(eq(o.id, sql`(${v.inputJson} ->> 'opportunityId')::uuid`), eq(o.entityId, v.entityId)),
    )
    .where(
      and(
        inArray(v.id, input.commandIds),
        eq(v.userId, ctx.principal.id),
        eq(v.state, 'confirmed'),
        inArray(v.entityId, [...ctx.entityIds]),
      ),
    );
  return rows.map(({ actionType, resultId, ...link }) =>
    VoiceCommandLinkDto.parse({
      ...link,
      taskId: actionType === createTask.name ? resultId : null,
    }),
  );
}
