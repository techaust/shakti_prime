// Two HR Admins on one person's form (docs/runs/phase7/vs-people-hr.md, review finding 3), whole on
// real Postgres. `hr.employee.update` writes every detail, so a form opened before another
// person's save is refused with what changed; nothing is undone unseen. Made-up people, in
// company 3.
import {
  AsReadChange,
  DomainError,
  EmployeeFormFacts,
  newId,
  type EmployeeDto,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, testTag } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { createEmployee, updateEmployee } from '../../src/commands/hr/employees';
import { getEmployee } from '../../src/queries/hr/hr';
import { heldCommand, meets } from '../held-command';

const E = 3;
const TAG = testTag(6);
const PHONE = '+919811100022';

let hr: Principal;
let other: Principal;
let boss: EmployeeDto;

const add = (name: string) =>
  executeCommand(hr, {}, createEmployee, {
    entityId: E,
    name: `${name} ${TAG}`,
    joinedOn: '2030-01-01',
  });

beforeAll(async () => {
  hr = await createTestPrincipal('hr_admin', [E]);
  other = await createTestPrincipal('hr_admin', [E]);
  boss = await add('Boss');
});
afterAll(async () => {
  await closeDb();
});

/** What the form opens with: the real query of its page. */
const opened = async (id: string) => {
  const { employee } = await executeQuery(hr, {}, (ctx) => getEmployee(ctx, { id }));
  return EmployeeFormFacts.parse(employee);
};
type Details = Partial<EmployeeFormFacts>;
/** A save sends every box of the form: what was typed, and the rest as it was opened. */
const save = (by: Principal, id: string, seen: EmployeeFormFacts, typed: Details) =>
  executeCommand(by, {}, updateEmployee, { id, ...seen, ...typed, seen });

async function refused(pressed: Promise<unknown>) {
  const error: unknown = await pressed.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) throw new Error('the save was not refused');
  expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
  return AsReadChange.parse(error.details?.asRead);
}

describe('a form opened before somebody else saved', () => {
  it('is refused with what changed and by whom; the other’s number and manager stay', async () => {
    const { id } = await add('Worker');
    const seen = await opened(id);
    await save(other, id, seen, { phone: PHONE, managerId: boss.id });

    const told = await refused(save(hr, id, seen, { office: 'Pune' }));
    expect(told).toMatchObject({
      changed: expect.arrayContaining(['phone', 'managerId']) as unknown,
      by: { kind: 'person', name: 'test hr_admin' },
      now: { phone: PHONE, managerId: boss.id },
    });
    expect(told.changed).toHaveLength(2);
    expect(await opened(id)).toEqual({ ...seen, phone: PHONE, managerId: boss.id });

    // Read, and pressed again: both people's changes stand.
    await save(hr, id, EmployeeFormFacts.parse(told.now), { office: 'Pune' });
    expect(await opened(id)).toEqual({
      ...seen,
      phone: PHONE,
      managerId: boss.id,
      office: 'Pune',
    });
  });

  it('waits for a save that is under way, and is held to it', async () => {
    const { id } = await add('Two at once');
    const seen = await opened(id);
    const saving = await heldCommand(other, updateEmployee, { id, ...seen, phone: PHONE, seen });
    const met = await meets(saving, () => save(hr, id, seen, { office: 'Pune' }));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await opened(id)).toEqual({ ...seen, phone: PHONE });
  });

  it('passes when the record was saved again as it was', async () => {
    const { id } = await add('As it was');
    const seen = await opened(id);
    await save(other, id, seen, {});
    await save(hr, id, seen, { office: 'Pune' });
    expect((await opened(id)).office).toBe('Pune');
  });

  it('asks an older page to refresh, and keeps no phone digits of either in the trail', async () => {
    const { id } = await add('Trail');
    const seen = await opened(id);
    await save(other, id, seen, { phone: PHONE });
    await refused(save(hr, id, seen, { phone: '+919811100033' }));
    const old: unknown = await executeCommand(hr, {}, updateEmployee, {
      id,
      ...seen,
    } as never).catch((e: unknown) => e);
    expect(old).toMatchObject({ code: 'conflict', details: { reason: 'conflict' } });

    const rows = await asMigrator(
      (m) => m<{ outcome: string; input: string; after: string | null }[]>`
        select outcome, input_json::text as input, after_json::text as after from audit_logs
         where command = 'hr.employee.update' and actor_principal_id in (${hr.id}, ${other.id})
           and (aggregate_id = ${id} or input_json->>'id' = ${id})`,
    );
    expect(rows.map((r) => r.outcome).sort()).toEqual(expect.arrayContaining(['failed', 'ok']));
    for (const row of rows) {
      expect(row.input).toContain('phoneOnRecord');
      expect(JSON.stringify(row)).not.toMatch(/98111|1000(22|33)|seen/);
    }
  });

  it('tells nobody of a record they may not read', async () => {
    const { id } = await add('Elsewhere');
    const seen = await opened(id);
    const elsewhere = await createTestPrincipal('hr_admin', [4], { id: newId() });
    await expect(save(elsewhere, id, seen, { office: 'Pune' })).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'employee_missing' },
    });
  });
});
