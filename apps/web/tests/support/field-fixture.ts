// The records a field app suite works on (G4, docs/runs/phase4/g4-phase4-exit.md points 1 and 2):
// a company's office person, customers with a confirmed order and its active project, the people
// on it, visits, an open survey, a published checklist and a delivery on the road, written with
// the migrator connection under ids of one prefix, and removed with them. Values are synthetic.
import {
  newId,
  type FilePurpose,
  type Principal,
  type StaffRoleKey,
  type SyncChange,
} from '@shakti/contracts';
import {
  asMigrator,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { executeQuery, syncPull, type FileStore } from '@shakti/domain';
import { createHash } from 'node:crypto';
import { completeRoute, presignRoute, type FileRouteDeps } from '../../src/files/routes';
import { completeUploadFor, presignUpload } from '../../src/files/uploads';
import { FIELD_ISSUER, fieldHeaders, type SignedInPhone } from './field-phone';

/**
 * A person's first whole pull of a company, straight from one pool: every page of it, since the
 * company's items come first and fill more than one on a database that has had many runs.
 */
export async function wholePull(
  principal: Principal,
  entityId: number,
  pool: 'app_user' | 'reader',
): Promise<SyncChange[]> {
  const changes: SyncChange[] = [];
  const cursorKey = new Uint8Array(32);
  let since: string | undefined;
  for (;;) {
    const page = await executeQuery(
      principal,
      { requestId: newId(), entityIds: [entityId] },
      syncPull({ limit: 1000, cursorKey, ...(since === undefined ? {} : { since }) }),
      { name: 'fieldWholePull', pool },
    );
    if (page.kind !== 'changes') throw new Error('no changes');
    changes.push(...page.response.changes);
    if (!page.response.hasMore) return changes;
    since = page.response.nextCursor;
  }
}

export interface FieldJob {
  id: string;
  orderId: string;
  accountId: string;
  siteId: string;
  /** Each step's id by its key, in the order given. */
  steps: Record<string, string>;
}

export interface FieldFixture {
  entityId: number;
  /** The office's Project Manager, who owns every project and records the rows. */
  office: Principal;
  /** A step key of this run, whose newest checklist is the run's own. */
  qcStep: string;
  /** The next id of the prefix. */
  nextId(): string;
  /** A person of the company with a staff record (for a check-in), not yet with a phone. */
  person(roleKey: StaffRoleKey, name: string): Promise<{ userId: string }>;
  /**
   * A confirmed order of a new customer (or of `accountId`, a customer the company already knows)
   * with its project: a farmer pump's standard one, or a PM Surya Ghar rooftop with `surya_ghar`.
   */
  job(options: {
    assignees: readonly string[];
    steps: readonly string[];
    state?: 'active' | 'on_hold';
    accountId?: string;
    flow?: 'standard' | 'surya_ghar';
  }): Promise<FieldJob>;
  assign(job: FieldJob, personId: string): Promise<void>;
  unassign(job: FieldJob, personId: string): Promise<void>;
  /** A visit of one step by the engineer, `hours` from now. */
  visit(
    job: FieldJob,
    stepKey: string,
    engineerId: string,
    state: 'proposed' | 'confirmed',
    hours?: number,
  ): Promise<string>;
  /** An open pump survey of the job, made by the office for the engineer. */
  survey(job: FieldJob, engineerId: string): Promise<string>;
  /** The run's checklist of `qcStep`, one yes or no item. */
  checklist(version: number): Promise<string>;
  /** A delivery of the job's order that has left the hub. */
  inTransit(job: FieldJob): Promise<string>;
  remove(): Promise<void>;
}

/** A fixture of company `entityId` under the id prefix `prefix` (30 hexadecimal characters). */
export async function fieldFixture(prefix: string, entityId: number): Promise<FieldFixture> {
  if (!/^[0-9a-f-]{30}$/.test(prefix)) throw new Error('a prefix of 30 characters');
  const fixed = (n: number) => `${prefix}${n.toString(16).padStart(6, '0')}`;
  const priceList = fixed(0x000001);
  const hub = fixed(0x000002);
  let serial = 0x000100;
  const nextId = () => fixed((serial += 1));
  const qcStep = `g4_${inLetters(newId().slice(-6)).toLowerCase()}`;

  const remove = async (): Promise<void> => {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const orders = tx`select id from sales_orders where price_list_id = ${priceList}`;
        const projects = tx`select id from projects where sales_order_id in (${orders})`;
        await tx`delete from document_intakes where project_id in (${projects})`;
        await tx`delete from document_requests where project_id in (${projects})`;
        await tx`delete from discom_packs where project_id in (${projects})`;
        await tx`delete from subsidy_gate_events where project_id in (${projects})`;
        await tx`delete from subsidy_gates where project_id in (${projects})`;
        await tx`delete from subsidy_applications where project_id in (${projects})`;
        await tx`delete from project_handovers where project_id in (${projects})`;
        await tx`delete from survey_photos where project_id in (${projects})`;
        await tx`delete from surveys where project_id in (${projects})`;
        await tx`delete from project_signatures where project_id in (${projects})`;
        await tx`delete from qc_inspections where project_id in (${projects})`;
        await tx`delete from checklists where step_key = ${qcStep}`;
        await tx`delete from schedule_slots where project_id in (${projects})`;
        await tx`delete from dispatches where sales_order_id in (${orders})`;
        await tx`delete from project_assignments where project_id in (${projects})`;
        await tx`delete from project_milestones where project_id in (${projects})`;
        await tx`delete from projects where sales_order_id in (${orders})`;
        await tx`delete from sales_orders where price_list_id = ${priceList}`;
        await tx`delete from customer_sites where id::text like ${`${prefix}%`}`;
        const accounts = tx`select id from accounts where id::text like ${`${prefix}%`}`;
        await tx`delete from identity_documents where account_id in (${accounts})`;
        await tx`delete from documents where account_id in (${accounts})`;
        await tx`delete from files where account_id in (${accounts})`;
        await tx`delete from account_entities where account_id::text like ${`${prefix}%`}`;
        await tx`delete from accounts where id::text like ${`${prefix}%`}`;
        await tx`delete from price_lists where id = ${priceList}`;
        await tx`delete from warehouses where id = ${hub}`;
      }),
    );
  };

  await remove();
  const teamId = await createTestTeam(entityId, `g4 field team ${prefix.slice(-4)}`);
  const officeUser = await createTestUser([{ entityId, roleKey: 'project_manager' }], {
    name: 'G4 field office',
  });
  const office = principalFor('project_manager', [entityId], { id: officeUser.id });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, ${entityId}, ${9400 + (Number.parseInt(prefix.slice(-2), 16) % 90)},
                '2090-01-01', now())`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${hub}, ${`G4${inLetters(`${prefix.slice(-2)}${hub.slice(-2)}`).toUpperCase()}`}, 'G4 field hub', 'godown', '08',
                '302001', ${office.id})`;
    }),
  );

  return {
    entityId,
    office,
    qcStep,
    nextId,
    async person(roleKey, name) {
      const user = await createTestUser([{ entityId, roleKey }], { name });
      await asMigrator(
        (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
                 values (${newId()}, ${entityId}, ${user.id}, ${name}, '2030-01-01', ${office.id})`,
      );
      return { userId: user.id };
    },
    async job({ assignees, steps, state = 'active', accountId, flow = 'standard' }) {
      const account = accountId ?? nextId();
      const rooftop = flow === 'surya_ghar';
      const site = nextId();
      const order = nextId();
      const project = nextId();
      const ids = Object.fromEntries(steps.map((k) => [k, nextId()]));
      const by = office.id;
      await asMigrator((m) =>
        m.begin(async (tx) => {
          if (accountId === undefined) {
            await tx`insert into accounts (id, type, name, created_by)
              values (${account}, 'farm', 'g4 field customer', ${by})`;
            await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
              values (${nextId()}, ${account}, ${entityId}, ${by}, ${teamId}, ${by})`;
          }
          await tx`insert into customer_sites (id, account_id, type, village, pin, created_by)
            values (${site}, ${account}, ${rooftop ? 'rooftop' : 'borewell'}, 'g4 field village', '302001', ${by})`;
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                     price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${order}, ${entityId}, ${`G4/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account},
                    'farm', ${site}, ${tierId('dealer')}, ${priceList}, '08', 'intra', 'confirmed', 0, 0, 0, 0,
                    0, 0, 0, now(), ${by}, ${by})`;
          await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                     segment, scheme, flow, state, hold_reason, owner_id, created_by)
            values (${project}, ${entityId}, ${`G4/PRJ/2098-99/${inLetters(project.slice(-6))}`}, '2098-99',
                    ${order}, ${account}, ${site}, ${rooftop ? 'residential_rooftop' : 'farmer_pumps'},
                    ${rooftop ? 'pm_surya_ghar' : 'none'}, ${flow}, ${state},
                    ${state === 'on_hold' ? 'waiting for the customer' : null}, ${by}, ${by})`;
          for (const [i, key] of steps.entries()) {
            await tx`insert into project_milestones (id, entity_id, project_id, position, key)
              values (${ids[key] ?? ''}, ${entityId}, ${project}, ${i + 1}, ${key})`;
          }
          for (const person of assignees) {
            await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
              values (${nextId()}, ${entityId}, ${project}, ${person}, ${by})`;
          }
        }),
      );
      return { id: project, orderId: order, accountId: account, siteId: site, steps: ids };
    },
    async assign(job, personId) {
      await asMigrator(
        (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${nextId()}, ${entityId}, ${job.id}, ${personId}, ${office.id})`,
      );
    },
    async unassign(job, personId) {
      await asMigrator(
        (m) =>
          m`delete from project_assignments where project_id = ${job.id} and person_id = ${personId}`,
      );
    },
    async visit(job, stepKey, engineerId, state, hours = 2) {
      const id = nextId();
      const by = office.id;
      const confirmed = state === 'confirmed';
      await asMigrator(
        (m) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                   starts_at, ends_at, state, proposed_by, confirmed_at, confirmed_by, created_by)
          values (${id}, ${entityId}, ${job.id}, ${job.steps[stepKey] ?? ''}, ${engineerId},
                  now() + make_interval(hours => ${hours}), now() + make_interval(hours => ${hours + 1}),
                  ${state}, ${by}, ${confirmed ? new Date() : null}, ${confirmed ? by : null}, ${by})`,
      );
      return id;
    },
    async survey(job, engineerId) {
      const id = nextId();
      await asMigrator(
        (
          m,
        ) => m`insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
          values (${id}, ${entityId}, ${job.id}, 'pump', ${engineerId}, '{}'::jsonb, ${office.id})`,
      );
      return id;
    },
    async checklist(version) {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
          values (${id}, ${entityId}, 'farmer_pumps', ${qcStep}, ${version},
                  '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no", "min": null, "max": null}]'::jsonb,
                  ${office.id})`,
      );
      return id;
    },
    async inTransit(job) {
      // An id of its own, since the outbox keeps every earlier run's events.
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, consignment_value, departed_at, driver_name, created_by)
          values (${id}, ${entityId}, ${700_000 + ((serial += 1) % 100_000)}, 'delivery', ${job.orderId}, ${hub},
                  'in_transit', 0, now(), 'G4 field driver', ${office.id})`,
      );
      return id;
    },
    remove,
  };
}

/**
 * A field photo uploaded as the phone uploads it: `POST /files/presign` with its bearer, the
 * bytes to the store, `POST /files/:id/complete`. Its checks are left running, as the phone sends
 * the command naming it before the file check worker runs.
 */
export async function uploadFromPhone(
  phone: SignedInPhone,
  deps: Omit<FileRouteDeps, 'presign' | 'complete'>,
  store: FileStore,
  file: { entityId: number; purpose: FilePurpose; capture?: boolean },
): Promise<string> {
  const png = file.purpose === 'signature';
  const bytes = new Uint8Array(Buffer.from(`${file.purpose} ${newId()}`));
  const contentType = png ? 'image/png' : 'image/jpeg';
  const routeDeps: FileRouteDeps = {
    ...deps,
    presign: (principal, input, call) => presignUpload(principal, input, call, store),
    complete: (principal, fileId, input, call) =>
      completeUploadFor(principal, fileId, input.purpose, call, store),
  };
  const headers = (key: string) =>
    fieldHeaders(phone.token, { 'content-type': 'application/json', 'idempotency-key': key });
  const presigned = await presignRoute(
    new Request(`${FIELD_ISSUER}/api/v1/files/presign`, {
      method: 'POST',
      headers: headers(crypto.randomUUID()),
      body: JSON.stringify({
        entityId: file.entityId,
        purpose: file.purpose,
        name: png ? 'signature.png' : 'photo.jpg',
        contentType,
        size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        ...(file.capture === true
          ? { capture: { at: new Date().toISOString(), lat: 26.9, lng: 75.8, accuracyM: 10 } }
          : {}),
      }),
    }),
    routeDeps,
  );
  const slot = (await presigned.json()) as { fileId?: string };
  if (presigned.status !== 200 || slot.fileId === undefined) {
    throw new Error(`presign answered ${String(presigned.status)}: ${JSON.stringify(slot)}`);
  }
  const [row] = await asMigrator(
    (m) => m<{ key: string }[]>`select key from files where id = ${slot.fileId ?? ''}`,
  );
  await store.put(row?.key ?? '', bytes, contentType);
  const completed = await completeRoute(
    new Request(`${FIELD_ISSUER}/api/v1/files/${slot.fileId}/complete`, {
      method: 'POST',
      headers: headers(crypto.randomUUID()),
      body: JSON.stringify({ purpose: file.purpose }),
    }),
    { id: slot.fileId },
    routeDeps,
  );
  if (completed.status !== 200) {
    throw new Error(`complete answered ${String(completed.status)}: ${await completed.text()}`);
  }
  return slot.fileId;
}
