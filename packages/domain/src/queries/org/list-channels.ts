import {
  DomainError,
  ENTITY_CHANNEL_KINDS,
  ListEntityChannelsInput,
  type EntityChannelDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { toEntityChannelDto } from '../../commands/org/channels';

/**
 * `org.channel.list`: a company's numbers in use, in the order of `ENTITY_CHANNEL_KINDS`, for
 * Settings › Companies › Channels. Any principal acting in the company reads them (the
 * `entity_channels` read policy); at most one per channel (`entity_channels_active_unique`), so the
 * list is short and served by that index.
 */
export async function listEntityChannels(
  ctx: Pick<RequestContext, 'tx' | 'entityIds'>,
  rawInput: ListEntityChannelsInput,
): Promise<EntityChannelDto[]> {
  const input = ListEntityChannelsInput.parse(rawInput);
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const c = schema.entityChannels;
  const rows = await ctx.tx
    .select()
    .from(c)
    .where(and(eq(c.entityId, input.entityId), eq(c.isActive, true)));
  return rows.map(toEntityChannelDto).sort(byChannel);
}

const order = (channel: string) => ENTITY_CHANNEL_KINDS.indexOf(channel as never);
const byChannel = (a: EntityChannelDto, b: EntityChannelDto) => order(a.channel) - order(b.channel);

/** The most numbers out of use Settings › Companies › Channels offers to bring back. */
export const OUT_OF_USE_LIST_MAX = 50;

/**
 * `org.channel.list_out_of_use`: a company's numbers out of use, which `org.channel.restore` may
 * bring back, by channel and the last taken out first. A number set and taken out more than once
 * shows once, as its last row, and one in use on the channel again is not listed. Only who may
 * bring one back reads them, with the service's reference and the DLT header they carry
 * (`admin.entities.write` for the whole group): nobody calls or writes from them.
 */
export async function listOutOfUseEntityChannels(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: ListEntityChannelsInput,
): Promise<EntityChannelDto[]> {
  checkPermission(ctx.principal, 'admin.entities.write', 'all');
  const input = ListEntityChannelsInput.parse(rawInput);
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const c = schema.entityChannels;
  const rows = await ctx.tx
    .select()
    .from(c)
    .where(
      and(
        eq(c.entityId, input.entityId),
        eq(c.isActive, false),
        // No later row of the same number on the channel: neither one in use nor one taken out since.
        sql`not exists (
          select 1 from entity_channels later
           where later.entity_id = ${c.entityId} and later.channel = ${c.channel}
             and later.number_e164 = ${c.numberE164} and later.id <> ${c.id}
             and (later.is_active or (later.updated_at, later.id) > (${c.updatedAt}, ${c.id})))`,
      ),
    )
    .orderBy(desc(c.updatedAt), desc(c.id))
    .limit(OUT_OF_USE_LIST_MAX);
  // The sort is stable, so within a channel the last taken out stays first.
  return rows.map(toEntityChannelDto).sort(byChannel);
}
