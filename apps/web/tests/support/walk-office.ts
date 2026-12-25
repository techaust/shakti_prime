import { newId } from '@shakti/contracts';
import { asMigrator, inLetters } from '@shakti/db/testing';
import { memoryFileStore, memoryKeyValue, memoryLogger } from '@shakti/domain';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { completeRoute, presignRoute, type FileRouteDeps } from '../../src/files/routes';
import { completeUploadFor, presignUpload } from '../../src/files/uploads';
import { syncPullRoute, syncPushRoute } from '../../src/sync/routes';
import { fieldFixture, type FieldJob } from './field-fixture';
import {
  bearerFor,
  FIELD_ISSUER,
  fieldAddress,
  fieldKeys,
  fieldMobileDeps,
  fieldSyncDeps,
  signInPhone,
  type SignedInPhone,
} from './field-phone';

/*
 * The office that the field app's walks (`apps/field/src/walk`) talk to: the app's own engine on
 * its own store, against the real sync and file routes on Postgres. Served on a port of this
 * machine alone, for the length of one test. The apps share no code: only these calls join them.
 *   - `/app/api/v1/...`: the routes as the phone calls them; the person is named in `x-walk-user`,
 *     and their bearer is made here;
 *   - `/store/<file id>`: a photo's bytes, as the signed address takes them;
 *   - `/office/...`: a new person, a new job, a person taken off one, and what they have made.
 */

const E = 2;

const bytesOf = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

export async function walkOffice(prefix: string) {
  const field = await fieldKeys();
  const fx = await fieldFixture(prefix, E);
  const store = memoryFileStore();
  const logger = memoryLogger();
  const phones = new Map<string, SignedInPhone>();
  const jobs = new Map<string, FieldJob>();
  const NAME = `walk engineer ${inLetters(newId().slice(-6))}`;
  // The calls allowed a person and an address in five minutes are more than any person makes, and
  // fewer than a walk does.
  let keyValue = memoryKeyValue();
  let calls = 0;

  const checklistId = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
      values (${checklistId}, ${E}, 'farmer_pumps', ${fx.qcStep}, 1, ${m.json([
        { key: 'earthing', label: 'Earthing done', kind: 'yes_no', min: null, max: null },
        {
          key: 'panel_photo',
          label: 'Photo of the panel',
          kind: 'photo_required',
          min: null,
          max: null,
        },
      ])}, ${fx.office.id})`,
  );

  const office: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    async person() {
      const { userId } = await fx.person('field_engineer', NAME);
      phones.set(
        userId,
        await signInPhone(field, { userId, roleKey: 'field_engineer', entityIds: [E] }),
      );
      return { userId, qcStep: fx.qcStep, checklistId };
    },
    async job({ assignees }) {
      const job = await fx.job({
        assignees: assignees as string[],
        steps: ['survey', fx.qcStep, 'handover'],
      });
      jobs.set(job.id, job);
      return { id: job.id, steps: job.steps };
    },
    async unassign({ jobId, userId }) {
      const job = jobs.get(String(jobId));
      if (job === undefined) throw new Error('no such job');
      await fx.unassign(job, String(userId));
      return {};
    },
    async made({ userId, jobIds }) {
      const person = String(userId);
      const ofJobs = jobIds as string[];
      const [made] = await asMigrator(
        (m) => m<Record<string, unknown>[]>`select
          (select coalesce(json_agg(json_build_object('id', e.id, 'at', e.occurred_at)), '[]')
             from attendance_events e where e.created_by = ${person}) as "checkIns",
          (select coalesce(json_agg(json_build_object('id', c.id, 'state', c.state, 'lines',
                    (select coalesce(json_agg(json_build_object('description', l.description,
                              'receiptFileId', l.receipt_file_id)), '[]')
                       from expense_lines l where l.claim_id = c.id))), '[]')
             from expense_claims c where c.created_by = ${person}) as claims,
          (select coalesce(json_agg(json_build_object('state', s.state, 'answers', s.answers_json)),
                    '[]')
             from surveys s where s.project_id = any(${ofJobs}::uuid[])) as surveys,
          (select count(*)::int from survey_photos p
             where p.project_id = any(${ofJobs}::uuid[]) and p.removed_at is null) as "surveyPhotos",
          (select count(*)::int from qc_inspections q
             where q.project_id = any(${ofJobs}::uuid[])) as checks,
          (select count(*)::int from project_signatures s
             where s.project_id = any(${ofJobs}::uuid[])) as signatures`,
      );
      return made;
    },
  };

  /** A call of the phone, to the route it names. */
  async function route(request: IncomingMessage, url: URL, body: Buffer): Promise<Response> {
    calls += 1;
    if (calls % 40 === 0) keyValue = memoryKeyValue();
    const phone = phones.get(String(request.headers['x-walk-user']));
    if (phone === undefined) throw new Error('nobody of the walk');
    const headers = new Headers();
    for (const name of ['content-type', 'idempotency-key', 'x-app-version', 'x-field-status']) {
      const value = request.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    headers.set('authorization', `Bearer ${await bearerFor(field, phone)}`);
    headers.set('x-forwarded-for', fieldAddress());
    const call = new Request(url, {
      method: request.method ?? 'GET',
      headers,
      ...(body.length === 0 ? {} : { body: new Uint8Array(body) }),
    });
    const syncDeps = fieldSyncDeps(field, keyValue, logger);
    const fileDeps: FileRouteDeps = {
      principal: () => Promise.resolve(undefined),
      mobile: fieldMobileDeps(field, keyValue, logger),
      keyValue,
      options: () => ({}),
      env: field.env as NodeJS.ProcessEnv,
      presign: (principal, input, at) => presignUpload(principal, input, at, store),
      complete: (principal, fileId, input, at) =>
        completeUploadFor(principal, fileId, input.purpose, at, store),
    };
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/sync/pull') return syncPullRoute(call, syncDeps);
    if (path === '/sync/push') return syncPushRoute(call, syncDeps);
    if (path === '/files/presign') return presignRoute(call, fileDeps);
    const [, id] = /^\/files\/([^/]+)\/complete$/.exec(path) ?? [];
    if (id === undefined) throw new Error(`no walk calls ${path}`);
    return completeRoute(call, { id }, fileDeps);
  }

  async function answer(request: IncomingMessage): Promise<{ status: number; body: string }> {
    const body = await bytesOf(request);
    const path = request.url ?? '/';
    if (path.startsWith('/office/')) {
      const act = office[path.slice('/office/'.length)];
      if (act === undefined) throw new Error(`the office does not ${path}`);
      const asked = JSON.parse(body.toString()) as Record<string, unknown>;
      return { status: 200, body: JSON.stringify(await act(asked)) };
    }
    if (path.startsWith('/store/')) {
      const [file] = await asMigrator(
        (m) =>
          m<{ key: string }[]>`select key from files where id = ${path.slice('/store/'.length)}`,
      );
      if (file === undefined) throw new Error('no such file');
      await store.put(file.key, new Uint8Array(body), String(request.headers['content-type']));
      return { status: 200, body: '{}' };
    }
    const response = await route(request, new URL(path.replace(/^\/app/, ''), FIELD_ISSUER), body);
    return { status: response.status, body: await response.text() };
  }

  /** What went wrong here, which no phone should ever be the cause of. */
  const failures: string[] = [];
  const server = createServer((request, response) => {
    answer(request)
      .catch((error: unknown) => {
        failures.push(`${request.url ?? ''}: ${String(error)}`);
        return { status: 500, body: JSON.stringify({ error: String(error) }) };
      })
      .then(({ status, body }) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(body);
      })
      .catch(() => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    failures: () => [
      ...failures,
      ...logger.entries.filter((e) => e.level === 'error').map((e) => JSON.stringify(e)),
    ],
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      const people = [...phones.keys()];
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from attendance_events where created_by = any(${people}::uuid[])`;
          await tx`delete from expense_lines where created_by = any(${people}::uuid[])`;
          await tx`delete from expense_claims where created_by = any(${people}::uuid[])`;
          await tx`delete from files where created_by = any(${people}::uuid[])`;
          // The scheduling board reads a company's first 200 engineers: these leave the company, and
          // are never removed themselves, since the audit trail names them.
          await tx`delete from user_entity_roles where user_id = any(${people}::uuid[])`;
          await tx`delete from employees where user_id = any(${people}::uuid[])`;
        }),
      );
      await fx.remove();
    },
  };
}
