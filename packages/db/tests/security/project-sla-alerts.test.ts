import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  tierId,
} from '../../src/testing/index';

/*
 * AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5, SECURITY §3.3): the alert
 * that a project's step ran past its days, raised only through `app.project_sla_alert_record()` by
 * a writer of the company's projects for the current step of a project in progress, never twice
 * within the repeat days; read with the project or by the person it was raised to; dismissed once,
 * by a person, its recipient or a writer of the company's projects, and nothing else of it
 * changed. The Orchestrator reads its own open suggestions through `app.orchestrator_open_steps()`
 * and no one else does. Every value here is made up.
 */

afterAll(closeDb);

const E = 1;
const OTHER = 2;

/** The database's own message, whether the driver error is thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let manager: Principal; // Project Manager of company 1: projects.write for the company
let otherManager: Principal; // Project Manager of company 1 who runs none of these projects
let engineer: Principal; // Field Engineer of company 1, on the project: projects.write for own
let accountant: Principal; // Accounts of company 1: projects.read for the company, no write
let telecaller: Principal; // a caller of company 1: no projects.read
let account: string;

const orchestrator = (entityIds: number[] = [E]): Principal =>
  principalFor('agent:orchestrator', entityIds, { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] });

interface Project {
  id: string;
  steps: [string, string];
}

/** A standard project of `entityId` owned by `ownerId`, in `state`, with two open steps. */
async function projectOf(
  entityId: number,
  ownerId: string | null,
  state = 'active',
): Promise<Project> {
  const order = newId();
  const id = newId();
  const steps: [string, string] = [newId(), newId()];
  await asMigrator(async (m) => {
    await m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
               place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
               round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${entityId}, ${`AG2S/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${account},
              'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
              ${manager.id}, ${manager.id})`;
    await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
               scheme, flow, state, hold_reason, owner_id, created_by)
      values (${id}, ${entityId}, ${`AG2S/PRJ/2098-99/${id.slice(-8)}`}, '2098-99', ${order}, ${account},
              'farmer_pumps', 'none', 'standard', ${state},
              ${state === 'on_hold' ? 'held for the suite' : null}, ${ownerId}, ${manager.id})`;
    await m`insert into project_milestones (id, entity_id, project_id, position, key) values
      (${steps[0]}, ${entityId}, ${id}, 1, 'survey'), (${steps[1]}, ${entityId}, ${id}, 2, 'dispatch')`;
  });
  return { id, steps };
}

/** Raises the alert of `project`'s step through the definer, as `who`. */
const raise = (who: Principal, project: Project, step = project.steps[0], entityId = E) =>
  asPrincipal(who, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      select id, recipient_id from app.project_sla_alert_record(${newId()}::uuid, ${entityId}::smallint,
        ${project.id}::uuid, ${step}::uuid, 2, 3)`)) as unknown as {
      id: string;
      recipient_id: string | null;
    }[];
    return rows;
  });

const reads = (who: Principal, id: string) =>
  asPrincipal(who, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select id from project_sla_alerts where id = ${id}`,
    )) as unknown as unknown[];
    return rows.length === 1;
  });

const dismiss = (who: Principal, id: string, set = sql`dismissed_by = ${who.id}`) =>
  asPrincipal(who, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      update project_sla_alerts set dismissed_at = now(), dismiss_reason = 'in_hand', ${set}
       where id = ${id} returning id`)) as unknown as unknown[];
    return rows.length;
  });

beforeAll(async () => {
  manager = await createTestPrincipal('project_manager', [E]);
  otherManager = await createTestPrincipal('project_manager', [E]);
  engineer = await createTestPrincipal('field_engineer', [E]);
  accountant = await createTestPrincipal('accounts', [E]);
  telecaller = await createTestPrincipal('tele_caller_cc', [E]);
  account = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by)
      values (${account}, 'farm', 'sla alert customer', ${manager.id})`;
    await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by) values
      (${newId()}, ${account}, ${E}, ${manager.id}, ${manager.id}),
      (${newId()}, ${account}, ${OTHER}, ${manager.id}, ${manager.id})`;
  });
});

describe('project_sla_alerts: raising', () => {
  it('no request role inserts one directly', async () => {
    const project = await projectOf(E, manager.id);
    expect(
      await failure(
        asPrincipal(manager, ({ tx }) =>
          tx.execute(sql`insert into project_sla_alerts (id, entity_id, project_id, milestone_id, days_late, created_by)
            values (${newId()}, ${E}, ${project.id}, ${project.steps[0]}, 2, ${manager.id})`),
        ),
      ),
    ).toMatch(/permission denied/);
  });

  it('is raised by a writer of the company’s projects for the current step, to the owner, once within the days', async () => {
    const project = await projectOf(E, manager.id);
    const [alert] = await raise(otherManager, project);
    expect(alert?.recipient_id).toBe(manager.id);
    // Within the repeat days: nothing more, by anyone.
    expect(await raise(manager, project)).toEqual([]);
    expect(await raise(orchestrator(), project)).toEqual([]);
    // Raised by the Orchestrator for another project, to nobody when it has no owner.
    const [unowned] = await raise(orchestrator(), await projectOf(E, null));
    expect(unowned?.recipient_id).toBeNull();
  });

  it('is refused for another step, a project not in progress, without the grant or outside the request', async () => {
    const project = await projectOf(E, manager.id);
    expect(await failure(raise(manager, project, project.steps[1]))).toMatch(/current one/);
    expect(await failure(raise(manager, await projectOf(E, manager.id, 'on_hold')))).toMatch(
      /not in progress/,
    );
    // A Field Engineer writes only the projects they are on; Accounts and a caller write none.
    for (const who of [engineer, accountant, telecaller]) {
      expect(await failure(raise(who, project))).toMatch(/projects.write is required/);
    }
    expect(await failure(raise(manager, project, project.steps[0], OTHER))).toMatch(
      /outside the request/,
    );
    // Another company's project, named under this company, is not in progress here.
    const other = await projectOf(OTHER, manager.id);
    expect(await failure(raise(manager, other))).toMatch(/not in progress/);
  });
});

describe('project_sla_alerts: reading', () => {
  it('is read with the project, by its recipient, and not by anyone else or from another company', async () => {
    const project = await projectOf(E, manager.id);
    const [alert] = await raise(otherManager, project);
    const id = alert?.id ?? '';
    expect(await reads(manager, id)).toBe(true);
    expect(await reads(accountant, id)).toBe(true);
    expect(await reads(orchestrator(), id)).toBe(true);
    // A Field Engineer not on the project and a caller read nothing.
    expect(await reads(engineer, id)).toBe(false);
    expect(await reads(telecaller, id)).toBe(false);
    expect(await reads({ ...manager, entityIds: [OTHER] }, id)).toBe(false);
  });
});

describe('project_sla_alerts: dismissing', () => {
  it('is its recipient’s or a writer of the company’s, once, by a person, changing nothing else', async () => {
    const project = await projectOf(E, manager.id);
    const [first] = await raise(otherManager, project);
    const id = first?.id ?? '';
    // An agent, a reader and someone not on it change nothing.
    expect(await dismiss(orchestrator(), id)).toBe(0);
    expect(await dismiss(accountant, id)).toBe(0);
    // Another column, or someone else named as dismissing it, is refused.
    expect(
      await failure(dismiss(manager, id, sql`dismissed_by = ${manager.id}, days_late = 9`)),
    ).toMatch(/permission denied/);
    expect(await failure(dismiss(manager, id, sql`dismissed_by = ${otherManager.id}`))).toMatch(
      /violates row-level security|changes only its dismissal/,
    );
    expect(await dismiss(manager, id)).toBe(1);
    // Once.
    expect(await dismiss(otherManager, id)).toBe(0);
    // A writer of the company's projects dismisses another.
    const [second] = await raise(manager, await projectOf(E, null));
    expect(await dismiss(otherManager, second?.id ?? '')).toBe(1);
    // No request role removes one.
    expect(
      await failure(
        asPrincipal(manager, ({ tx }) =>
          tx.execute(sql`delete from project_sla_alerts where id = ${id}`),
        ),
      ),
    ).toMatch(/permission denied/);
  });
});

describe('app.orchestrator_open_steps', () => {
  it('answers only the Orchestrator, about its own suggestions waiting, or lately rejected or dismissed, in its company', async () => {
    const project = await projectOf(E, manager.id);
    const runId = newId();
    const actionId = newId();
    const agent = AGENT_PRINCIPAL_IDS['agent:orchestrator'];
    await asMigrator(async (m) => {
      await m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values (${runId}, ${E}, 'agent:orchestrator', ${agent}, 'project_orchestration', 'projects.sla.alert', 'proposed', 'suite')`;
      await m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
        values (${actionId}, ${E}, ${runId}, 'agent:orchestrator', 'projects.sla.alert',
                jsonb_build_object('entityId', ${E}::int, 'projectId', ${project.id}::text,
                                   'milestoneId', ${project.steps[0]}::text),
                'needs_approval', 'proposed', ${agent})`;
      // A visit a person rejected a day ago holds; documents rejected thirty days ago no longer
      // do. Under Suggest, documents a person dismissed two days ago hold; an alert dismissed
      // thirty days ago no longer does.
      for (const [type, autonomy, state, days] of [
        ['projects.slot.propose', 'needs_approval', 'rejected', 1],
        ['documents.request.create', 'needs_approval', 'rejected', 30],
        ['documents.request.create', 'suggest', 'dismissed', 2],
        ['projects.sla.alert', 'suggest', 'dismissed', 30],
      ] as const) {
        await m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state,
                                           decided_by, decided_at, created_by)
          values (${newId()}, ${E}, ${runId}, 'agent:orchestrator', ${type},
                  jsonb_build_object('entityId', ${E}::int, 'projectId', ${project.id}::text,
                                     'milestoneId', ${project.steps[0]}::text),
                  ${autonomy}, ${state}, ${manager.id}, now() - make_interval(days => ${days}),
                  ${agent})`;
      }
    });
    const open = (who: Principal, entityId = E) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(
          sql`select action_type, milestone_id from app.orchestrator_open_steps(${entityId}::smallint, ${`{${project.id}}`}::uuid[], 7)`,
        ),
      );
    expect(
      ((await open(orchestrator())) as unknown as { action_type: string }[])
        .map((r) => r.action_type)
        .sort(),
    ).toEqual(['documents.request.create', 'projects.sla.alert', 'projects.slot.propose']);
    expect(await failure(open(manager))).toMatch(/only the Orchestrator/);
    expect(await failure(open(principalFor('agent:chief', [E])))).toMatch(/only the Orchestrator/);
    expect(await failure(open(orchestrator(), OTHER))).toMatch(/outside the request/);
  });
});
