import { asMigrator, closeDb } from '@shakti/db/testing';
import { SCHEDULE_JOURNEY as J } from '../support/users';
const D = '2098-07-15';
const P = '01990000-0000-7000-8000-0000100c';
const id = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const S = {
  a: id(1), b: id(2), h1: id(3), h2: id(4), night: id(5), gone: id(6), crewV: id(7), begun: id(8), else: id(9),
  suspended: id(0x20), left: id(0x21), crew: id(0x30), project2: id(0x40), order2: id(0x41),
};
async function rows() {
  await asMigrator((m) => m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const like = `${P}%`;
    await tx`delete from schedule_slots where id::text like ${like}`;
    await tx`delete from crew_members where crew_id::text like ${like}`;
    await tx`delete from crews where id::text like ${like}`;
    await tx`delete from holidays where id::text like ${like}`;
    await tx`delete from user_entity_roles where user_id::text like ${like}`;
    await tx`delete from users where id::text like ${like}`;
    await tx`delete from projects where id::text like ${like}`;
    const [ravi] = await tx`select id from users where name = 'Ravi Meena' order by created_at desc limit 1`;
    const by = ravi!.id;
    const pr = Object.values(J.bookedIds);
    const [step1] = await tx`select id from project_milestones where project_id = ${pr[0]!} order by position limit 1`;
    const [step2] = await tx`select id from project_milestones where project_id = ${pr[1]!} order by position limit 1`;
    await tx`insert into users (id, email, name, status) values (${S.suspended}, 'look-suspended@shakti.test', 'Mohan Lal Saini', 'suspended'), (${S.left}, 'look-left@shakti.test', 'Suresh Kumawat', 'active')`;
    await tx`insert into principals (id, kind, display_name) values (${S.suspended}, 'user', 'Mohan Lal Saini'), (${S.left}, 'user', 'Suresh Kumawat') on conflict do nothing`;
    const [fe] = await tx`select id from roles where key = 'field_engineer'`;
    await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, created_by) values (${id(0x50)}, ${S.suspended}, 1, ${fe!.id}, ${by})`;
    await tx`insert into crews (id, entity_id, name, lead_id, created_by) values (${S.crew}, 1, 'Installation crew two', ${S.left}, ${by})`;
    await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by) values (${id(0x51)}, 1, ${S.crew}, ${S.left}, ${by}), (${id(0x52)}, 1, ${S.crew}, ${by}, ${by})`;
    await tx`insert into holidays (id, entity_id, on_date, name, created_by) values (${id(0x60)}, 1, ${D}, 'Independence Day', ${by}) on conflict do nothing`;
    await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment, scheme, flow, owner_id, created_by)
      select ${S.project2}, 2, 'LOOK/PRJ/2098-99/0001', '2098-99', ${S.order2}, account_id, site_id, segment, scheme, flow, owner_id, created_by from projects where id = ${pr[0]!}`;
    const slot = (i: string, e: number, p: string, st: string, who: string | null, crew: string | null, from: string, to: string, state: string) =>
      tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id, starts_at, ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        values (${i}, ${e}, ${p}, ${st}, ${who}, ${crew}, ${from}, ${to}, ${state}, ${state === 'confirmed' ? new Date() : null}, ${state === 'confirmed' ? by : null}, ${by}, ${by})`;
    const at = (t: string, d = D) => `${d}T${t}:00+05:30`;
    await slot(S.a, 1, pr[0]!, step1!.id, by, null, at('10:00'), at('11:00'), 'confirmed');
    await slot(S.b, 1, pr[1]!, step2!.id, by, null, at('10:30'), at('11:30'), 'proposed');
    await slot(S.h1, 1, pr[0]!, step1!.id, by, null, at('13:30'), at('14:00'), 'confirmed');
    await slot(S.h2, 1, pr[1]!, step2!.id, by, null, at('13:30'), at('14:00'), 'confirmed');
    await slot(S.else, 2, S.project2, step1!.id, by, null, at('15:00'), at('17:00'), 'confirmed');
    await slot(S.night, 1, pr[1]!, step2!.id, null, S.crew, at('23:00'), at('02:00', '2098-07-16'), 'confirmed');
    await slot(S.crewV, 1, pr[0]!, step1!.id, null, S.crew, at('12:00', '2098-07-17'), at('13:00', '2098-07-17'), 'confirmed');
    await slot(S.gone, 1, pr[1]!, step2!.id, S.suspended, null, at('16:00'), at('17:00'), 'confirmed');
    const now = Date.now();
    await slot(S.begun, 1, pr[1]!, step2!.id, by, null, new Date(now - 1800e3).toISOString(), new Date(now + 1800e3).toISOString(), 'proposed');
  }));
}
const what = process.argv[2];
if (what === 'rows') await rows();
if (what === 'add')
    await asMigrator((m) => m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        select ${id(0x70)}, 1, p.id, s.id, u.id, ${D + 'T18:00:00+05:30'}, ${D + 'T19:00:00+05:30'}, 'confirmed', now(), p.owner_id, p.owner_id, p.owner_id
          from projects p join project_milestones s on s.project_id = p.id and s.position = 1, users u
         where p.id = ${J.waitingIds['desktop-light']} and u.name = (case when ${process.argv[3] ?? ''} = 'other' then 'field notices phone person' else 'Ravi Meena' end) order by u.created_at desc limit 1`;
    }));

if (what === 'remove')
    await asMigrator((m) => m.begin(async (tx) => { await tx`set local session_replication_role = replica`; await tx`delete from schedule_slots where id = ${id(0x70)}`; }));
await closeDb();
