import {
  ListVoiceCommandsInput,
  VoiceCommandDto,
  type VoiceCommandDto as VoiceCommandRow,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/** The most cards `/voice` shows at once: a few requests of the last minutes. */
const MAX_PROPOSALS = 20;

type ListContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/**
 * VC1's cards on `/voice` (docs/03-roadmap-appendix/phase6.md §5): one group's readings, or with
 * no group the person's proposals still undecided and filed in the last minutes, a lately expired
 * one included so its card can say so (filed within twice
 * `AGENT_DEFAULTS.voice.command.confirmMinutes`: open ones, and those that expired within as long
 * again). Read under the person's own sign-in: the table's policy gives
 * only their own, in the request's companies. The names on a card (the lead's customer and
 * village, the person the work is for) are read now, under the same policies, so a name the
 * viewer can no longer read is null. The data channel only ever carries the group's id.
 */
export async function listVoiceCommands(
  ctx: ListContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<VoiceCommandRow[]> {
  const input = parseQueryInput(ListVoiceCommandsInput, rawInput, 'voice.commands');
  checkPermission(ctx.principal, 'voice.use', 'all');
  const v = schema.voiceCommands;
  const window = AGENT_DEFAULTS.voice.command.confirmMinutes * 60_000;
  const which =
    input.groupId === undefined
      ? and(
          eq(v.userId, ctx.principal.id),
          eq(v.state, 'proposed'),
          gt(v.createdAt, new Date(now.getTime() - 2 * window)),
        )
      : and(eq(v.userId, ctx.principal.id), eq(v.groupId, input.groupId));
  const rows = await ctx.tx
    .select()
    .from(v)
    .where(and(which, inArray(v.entityId, [...ctx.entityIds])))
    .orderBy(desc(v.createdAt), v.id)
    .limit(MAX_PROPOSALS);
  if (rows.length === 0) return [];

  const inputs = rows.map((r) => r.inputJson as Record<string, unknown>);
  const leadIds = [
    ...new Set(inputs.map((i) => text(i.opportunityId)).filter((id): id is string => !!id)),
  ];
  const personIds = [
    ...new Set(
      inputs
        .map((i) => text(i.assigneeId) ?? text(i.ownerId))
        .filter((id): id is string => id !== undefined && id !== ctx.principal.id),
    ),
  ];

  const o = schema.opportunities;
  const a = schema.accounts;
  const cs = schema.customerSites;
  const leads = await ctx.tx
    .select({ id: o.id, customerName: a.name, village: cs.village })
    .from(o)
    .innerJoin(a, eq(a.id, o.accountId))
    .leftJoin(cs, eq(cs.id, o.siteId))
    .where(inArray(o.id, leadIds));
  const leadOf = new Map(leads.map((l) => [l.id, l]));
  const p = schema.principals;
  const people =
    personIds.length === 0
      ? []
      : await ctx.tx
          .select({ id: p.id, name: p.displayName })
          .from(p)
          .where(inArray(p.id, personIds));
  const nameOf = new Map(people.map((x) => [x.id, x.name]));

  return rows.map((row, i) => {
    const given = inputs[i] ?? {};
    const leadId = text(given.opportunityId) ?? '';
    const lead = leadOf.get(leadId);
    const personId = text(given.assigneeId) ?? text(given.ownerId);
    const forSelf = personId === undefined || personId === ctx.principal.id;
    const kind = text(given.kind);
    const dueAt = text(given.dueAt);
    return VoiceCommandDto.parse({
      id: row.id,
      groupId: row.groupId,
      entityId: row.entityId,
      actionType: row.actionType,
      state: row.state,
      expired: row.state === 'proposed' && row.expiresAt.getTime() <= now.getTime(),
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      opportunityId: leadId,
      customerName: lead?.customerName ?? null,
      village: lead?.village ?? null,
      personName: forSelf ? null : (nameOf.get(personId) ?? null),
      forSelf,
      taskKind: kind === 'callback' || kind === 'follow_up' ? kind : null,
      dueAt: dueAt === undefined ? null : new Date(dueAt).toISOString(),
      title: text(given.title) ?? null,
    });
  });
}
