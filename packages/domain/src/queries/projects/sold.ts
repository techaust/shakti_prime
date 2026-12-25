import {
  SoldOrdersInput,
  SoldProjectsDto,
  type ProjectFlow,
  type ProjectGoods,
  type ProjectState,
  type SubsidyGateState,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission, checkPerson } from '../../command/run-command';
import { soldWaiting } from '../../projects/sold';
import { parseQueryInput } from '../parse-input';
import { ROOFTOP_STAGES } from './project-facts';

/*
 * How the projects of the orders a person sold stand (docs/runs/phase7/fu-seller-sees.md): for the
 * page of a customer, or of one order. `app.sold_projects()` decides the orders and answers only
 * what a seller may have; an order that is not theirs is answered as one with no project.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface SoldRow {
  order_id: string;
  so_no: string;
  project_id: string | null;
  flow: ProjectFlow;
  state: ProjectState;
  step_key: string | null;
  step_title: string | null;
  steps_closed: number;
  steps_total: number;
  manager: string | null;
  next_visit_on: string | null;
  gate_state: SubsidyGateState | null;
  load_missing: boolean;
  check_state: 'submitted' | 'rejected' | null;
  check_owed: boolean;
  papers_came: boolean;
  customer_papers_missing: boolean;
  our_papers_missing: boolean;
  customer_asked: boolean;
  visit_kept: boolean;
  visit_booked: boolean;
  visit_made: boolean;
  goods: ProjectGoods | null;
}

/** The orders asked about, as the definers of the seller's reads take them. */
export function soldScope(input: z.output<typeof SoldOrdersInput>): SQL {
  return 'orderId' in input
    ? sql`${input.entityId}::smallint, null::uuid, ${input.orderId}::uuid`
    : sql`${input.entityId}::smallint, ${input.accountId}::uuid, null::uuid`;
}

/** Where the project stands, for "Step 2 of 5: Dispatch", as its own page has it. */
function stepOf(row: SoldRow) {
  if (row.flow === 'surya_ghar') {
    const number = (ROOFTOP_STAGES as string[]).indexOf(row.step_key ?? '') + 1;
    return { key: row.step_key, title: null, number, total: ROOFTOP_STAGES.length };
  }
  return {
    key: row.step_key,
    title: row.step_title,
    number: row.step_key === null ? row.steps_total : row.steps_closed + 1,
    total: row.steps_total,
  };
}

/** The projects of the orders the caller sold, the newest first (`projects.sold.read`). */
export async function readSoldProjects(
  ctx: Ctx,
  rawInput: unknown,
  now = new Date(),
): Promise<SoldProjectsDto> {
  const input = parseQueryInput(SoldOrdersInput, rawInput, 'projects.sold.read');
  checkPerson(ctx.principal, 'projects.sold.read');
  checkPermission(ctx.principal, 'projects.sold.read', 'own');
  assertEntityInScope(ctx.entityIds, input.entityId);
  const rows = (await ctx.tx.execute(
    sql`select * from app.sold_projects(${soldScope(input)})`,
  )) as unknown as SoldRow[];
  return SoldProjectsDto.parse({
    projects: rows.map((row) => {
      const { state } = row;
      const going = state === 'active' || state === 'on_hold';
      return {
        orderId: row.order_id,
        soNo: row.so_no,
        projectId: row.project_id,
        flow: row.flow,
        state,
        step: going ? stepOf(row) : null,
        waitsFor: going
          ? soldWaiting(
              {
                state,
                flow: row.flow,
                stepKey: row.step_key,
                gateState: row.gate_state,
                loadMissing: row.load_missing,
                checkState: row.check_state,
                checkOwed: row.check_owed,
                papersCame: row.papers_came,
                customerPapersMissing: row.customer_papers_missing,
                ourPapersMissing: row.our_papers_missing,
                customerAsked: row.customer_asked,
                visitKept: row.visit_kept,
                visitBooked: row.visit_booked,
                visitMade: row.visit_made,
                goods: row.goods,
              },
              now,
            )
          : null,
        nextVisitOn: going ? row.next_visit_on : null,
        manager: row.manager,
      };
    }),
  });
}
