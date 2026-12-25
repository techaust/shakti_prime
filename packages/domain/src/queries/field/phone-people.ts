import { IdSchema, ListPhonePeopleInput, PhonePeoplePageDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';

type PhonesContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const PersonCursor = z.tuple([z.string().max(400), IdSchema]);

interface PersonRow extends Record<string, unknown> {
  userId: string;
  name: string;
  entityIds: number[];
  phones: number;
  signedIn: number;
  emptying: number;
  lastSeenAt: string | Date | null;
}

/**
 * The page Phones as SQL (fu-phone-empty), `limit` rows after the keyset, exported so the plan can
 * be read of the very statement the page runs. The phones come under their own row security, so a
 * holder of `field.device.revoke` for a company counts only the phones they may sign out; the
 * companies are those of the request, and a person who works in none of them is not listed.
 */
export function phonePeopleSql(
  entityIds: readonly number[],
  limit: number,
  q?: string,
  after?: z.output<typeof PersonCursor>,
  userId?: string,
): SQL {
  const where: SQL[] = [sql`true`];
  if (q !== undefined) where.push(sql`p.display_name ilike ${containsPattern(q)}`);
  if (userId !== undefined) where.push(sql`p.id = ${userId}::uuid`);
  if (after !== undefined) {
    where.push(sql`(p.display_name, p.id) > (${after[0]}::text, ${after[1]}::uuid)`);
  }
  return sql`
    select p.id as "userId", p.display_name as name, c.ids as "entityIds", d.phones,
           d.signed_in as "signedIn", d.emptying, d.last_seen_at as "lastSeenAt"
      from (select md.user_id, count(*)::int as phones,
                   (count(*) filter (where md.revoked_at is null))::int as signed_in,
                   (count(*) filter (where md.empty_asked_at is not null
                                       and md.emptied_at is null))::int as emptying,
                   max(md.last_seen_at) as last_seen_at
              from mobile_devices md
             group by md.user_id) d
      join principals p on p.id = d.user_id
      join (select uer.user_id, array_agg(distinct uer.entity_id::int) as ids
              from user_entity_roles uer
             where uer.entity_id = any(${`{${entityIds.join(',')}}`}::int[])
             group by uer.user_id) c on c.user_id = d.user_id
     where ${sql.join(where, sql` and `)}
     order by p.display_name, p.id
     limit ${limit}`;
}

/**
 * The people who have signed in to the field app, by name, for whoever may sign their phones out
 * (`field.device.revoke`: the Executives, and the General Managers and Project Managers of their
 * companies): the way to a lost phone that opens nothing else of Admin › Team members. It answers a
 * name, the person's companies of the request and their phones in short, and no role, email,
 * website sign-in or invitation.
 */
export async function listPhonePeople(
  ctx: PhonesContext,
  rawInput: unknown,
): Promise<PhonePeoplePageDto> {
  const input = parseQueryInput(ListPhonePeopleInput, rawInput, 'field.phones.people');
  checkPermission(ctx.principal, 'field.device.revoke', 'entity');
  const after = input.cursor === undefined ? undefined : decodeCursor(PersonCursor, input.cursor);
  const q = input.q === undefined || input.q === '' ? undefined : input.q;
  const rows = (await ctx.tx.execute(
    phonePeopleSql(ctx.entityIds, input.limit + 1, q, after, input.userId),
  )) as unknown as PersonRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return PhonePeoplePageDto.parse({
    items: page.map((r) => ({
      ...r,
      lastSeenAt: r.lastSeenAt === null ? null : new Date(r.lastSeenAt).toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.name, last.userId])
        : null,
  });
}
