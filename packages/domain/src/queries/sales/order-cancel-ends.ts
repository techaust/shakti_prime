import { hasGrant, OrderCancelEndsDto, SalesOrderRefInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { checkOrderReader, requireOrder } from './order-readers';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The most items the question names; it counts the rest. */
const NAMED = 3;

/** The stock set aside for an order, by item (`reservations_order_idx`). */
export const orderStockHeldQuery = (input: SalesOrderRefInput): SQL => sql`
  select i.name, i.unit, sum(r.qty)::numeric(12, 3)::text as qty, count(*) over ()::int as items
    from reservations r
    join items i on i.id = r.item_id
   where r.entity_id = ${input.entityId} and r.sales_order_id = ${input.orderId}
     and r.state = 'active'
   group by i.id, i.name, i.unit
   order by i.name, i.id
   limit ${NAMED}`;

/**
 * The order's project that is not cancelled, whether it ends with the order by the rule of
 * `projects.project.cancel_for_order`, and its visits still to come, which end with it.
 */
export const orderProjectQuery = (input: SalesOrderRefInput): SQL => sql`
  select p.id, p.project_no as "projectNo", p.state = 'completed' as completed,
         p.flow = 'standard' and p.state in ('active', 'on_hold') and not exists (
           select 1 from project_milestones m where m.project_id = p.id and m.state = 'done'
         ) as ends,
         coalesce((
           select json_agg(json_build_object('at', s.starts_at, 'confirmed', s.state = 'confirmed')
                           order by s.starts_at, s.id)
             from schedule_slots s
            where s.project_id = p.id and s.entity_id = p.entity_id
              and s.state in ('proposed', 'confirmed') and s.starts_at > now()
         ), '[]'::json) as visits
    from projects p
   where p.entity_id = ${input.entityId} and p.sales_order_id = ${input.orderId}
     and p.state <> 'cancelled'
   limit 1`;

/** Whether a referral commission stands on the order. */
const orderCommissionQuery = (input: SalesOrderRefInput): SQL => sql`
  select exists (
    select 1 from commission_accruals c
     where c.entity_id = ${input.entityId} and c.sales_order_id = ${input.orderId}
       and c.state = 'accrued') as standing`;

interface ProjectRow {
  id: string;
  projectNo: string;
  completed: boolean;
  ends: boolean;
  visits: { at: string; confirmed: boolean }[];
}

/**
 * What ends with a confirmed order when it is cancelled now, for the question before it: the stock
 * set aside for it, its project with the visits still to come, and its referral commission. For
 * whoever may cancel it, and of each only what their own rights open: a null says that they may not
 * read it, never that there is none. It decides nothing: `sales.order.cancel` and the project's own
 * command read everything again.
 */
export async function readOrderCancelEnds(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderCancelEndsDto> {
  const query = 'sales.order.cancel_ends';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  checkPermission(ctx.principal, 'sales.order.cancel', 'entity');
  await requireOrder(ctx, input);
  const { permissions } = ctx.principal;
  const one = async <T>(statement: SQL) => (await ctx.tx.execute(statement)) as unknown as T[];

  const stock = hasGrant(permissions, 'inventory.stock.read', 'entity')
    ? await one<{ name: string; unit: string; qty: string; items: number }>(
        orderStockHeldQuery(input),
      )
    : null;
  const projects = hasGrant(permissions, 'projects.read', 'entity')
    ? await one<ProjectRow>(orderProjectQuery(input))
    : null;
  const commission =
    hasGrant(permissions, 'crm.config.write', 'all') ||
    hasGrant(permissions, 'finance.payment.write', 'own')
      ? await one<{ standing: boolean }>(orderCommissionQuery(input))
      : null;

  const project = projects?.[0];
  const visits = project?.ends === true ? project.visits : [];
  return OrderCancelEndsDto.parse({
    stock:
      stock === null
        ? null
        : {
            items: stock.map(({ name, unit, qty }) => ({ name, unit, qty })),
            count: stock[0]?.items ?? 0,
          },
    project:
      projects === null
        ? null
        : project === undefined
          ? 'none'
          : {
              id: project.id,
              projectNo: project.projectNo,
              becomes: project.ends ? 'cancelled' : project.completed ? 'finished' : 'kept',
              visits: {
                count: visits.length,
                confirmed: visits.filter((v) => v.confirmed).length,
                first: visits[0] === undefined ? null : new Date(visits[0].at).toISOString(),
              },
            },
    commission: commission === null ? null : commission[0]?.standing === true,
  });
}
