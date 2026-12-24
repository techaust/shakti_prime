import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { matchTier, NAME_SIMILARITY, similarityTo } from '../name-match';
import { containsPattern, matchesBySimilarity } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for staff by name, for whoever opens HR › Staff (`hr.leave.approve`, as the menu
 * asks): a name that holds the typed text or resembles it in spelling, the best match first. Row
 * security decides whom they read: HR and the Executive everyone, a General Manager their company, a
 * team lead the people they manage. People who left are found on that screen alone, when asked for.
 * No definer: the staff are a few hundred rows, which a scan reads at once (as `searchPeople()`).
 */
export function staffSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  checkPermission(ctx.principal, 'hr.leave.approve', 'team');
  const name = sql`e.name`;
  const closeness = similarityTo(input.q, name);
  return sql`
    select e.id, e.entity_id as "entityId", e.name, e.office
      from employees e
     where e.active
       and e.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
       and (e.name ilike ${containsPattern(input.q)}
            ${matchesBySimilarity(input.q) ? sql`or ${closeness} >= ${NAME_SIMILARITY}` : sql``})
     order by ${matchTier(input.q, name)} desc, ${closeness} desc, lower(e.name), e.id
     limit ${input.limit}`;
}
