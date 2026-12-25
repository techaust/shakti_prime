import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { NAME_SIMILARITY } from '../name-match';
import { matchesBySimilarity, numberText } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for projects: those the caller reads (`projects.read`, their own for a Field
 * Engineer or a Lead Converter) whose number holds the typed text (`numberText()`), or whose customer's name holds
 * it or resembles it in spelling. The candidates come, best match first, from the definer
 * `app.project_search_ids()`; this query reads those rows under the policies. The customer's name
 * comes through `app.project_customers()`, as on the projects list, since a Field Engineer reads
 * the project and not always the customer.
 */
export function projectSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  checkPermission(ctx.principal, 'projects.read', 'own');
  const q = numberText(input.q, 'project');
  const similarity = matchesBySimilarity(q) ? NAME_SIMILARITY : null;
  return sql`
    select p.id, p.entity_id as "entityId", p.project_no as "projectNo",
           c.account_name as "customerName", p.state
      from app.project_search_ids(${q}::text, ${similarity}::real, ${input.limit}::integer)
             with ordinality as found(id, n)
      join projects p on p.id = found.id
      left join lateral app.project_customers(array[p.id]) c on true
     where p.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
     order by found.n
     limit ${input.limit}`;
}
