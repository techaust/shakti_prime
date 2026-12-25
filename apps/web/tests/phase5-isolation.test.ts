import { newId, type PermissionGrant, type Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  PHASE5_PAGE_FOLDERS,
  PHASE5_PAGES,
  PHASE5_ROUTE_FOLDERS,
  PHASE5_ROUTES,
  testTag,
} from '@shakti/db/testing';
import {
  envelopeCipher,
  executeCommand,
  localKeyProvider,
  mapTallyCompany,
  memoryKeyValue,
  newConnectorKey,
  registerTallyConnector,
  revokeTallyConnector,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { upiQrUrl } from '../src/finance/upi-qr';
import {
  tallyBatchRoute,
  tallyCursorRoute,
  tallyHeartbeatRoute,
  tallyReleaseRoute,
  tallySnapshotRoute,
  type TallyRouteDeps,
} from '../src/integrations/tally/routes';
import { CONNECTOR_HEADERS, signConnectorRequest } from '../src/integrations/tally/signature';
import { navAnyOf, navRequires } from '../src/nav';

// G5's Phase 5 isolation sweep, the web's part (docs/runs/phase5/g5-phase5-exit.md point 4): every
// route the phase added under /api/v1 lets in only its own caller (the connector's signature, a
// signed QR address, QStash's signature) and reads nothing first; every page the phase added
// guards itself with the grants the inventory names. The tables and definers are packages/db's
// sweep, the queries, exports, events and files packages/domain's.

const APP_DIR = fileURLToPath(new URL('../src/app/', import.meta.url));
const API = join(APP_DIR, 'api/v1');
const BOS = join(APP_DIR, '(bos)');

/** Every folder under `root` holding `file`, relative to `root`, with forward slashes. */
function foldersWith(root: string, file: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const at = join(dir, name);
      if (statSync(at).isDirectory()) walk(at);
      else if (name === file) out.push(relative(root, dir).split('\\').join('/'));
    }
  };
  walk(root);
  return out.sort();
}

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

// ---- routes ----------------------------------------------------------------------------------------

describe('every Phase 5 route (completeness guard)', () => {
  it('lists every route of the phase’s folders under /api/v1', () => {
    const found = foldersWith(API, 'route.ts').filter((f) =>
      PHASE5_ROUTE_FOLDERS.some((p) => f === p || f.startsWith(`${p}/`)),
    );
    expect(found).toEqual(Object.keys(PHASE5_ROUTES).sort());
  });
});

const ORIGIN = 'http://localhost:3075';
const CONNECTOR_BASE = '/api/v1/connector/tally';

/** Each connector route by its folder, with the method and a body of the contract's shape. */
const CONNECTOR_ROUTES: Readonly<
  Record<
    string,
    {
      method: 'GET' | 'POST';
      path: string;
      route: (request: Request, deps: TallyRouteDeps) => Promise<Response>;
      body?: unknown;
    }
  >
> = {
  'connector/tally/batches': {
    method: 'POST',
    path: `${CONNECTOR_BASE}/batches`,
    route: tallyBatchRoute,
    body: { company: 'G5', entityCode: 'SS', fromAlterId: 0, maxAlterId: 1, vouchers: [] },
  },
  'connector/tally/cursor': {
    method: 'GET',
    path: `${CONNECTOR_BASE}/cursor?company=G5`,
    route: tallyCursorRoute,
  },
  'connector/tally/heartbeat': {
    method: 'POST',
    path: `${CONNECTOR_BASE}/heartbeat`,
    route: tallyHeartbeatRoute,
    body: {
      connectorVersion: '1.0.0',
      tallyVersion: 'TallyPrime 5.1',
      companies: [],
      queueDepth: 0,
    },
  },
  'connector/tally/release': {
    method: 'GET',
    path: `${CONNECTOR_BASE}/release`,
    route: tallyReleaseRoute,
  },
  'connector/tally/snapshot': {
    method: 'POST',
    path: `${CONNECTOR_BASE}/snapshot`,
    route: tallySnapshotRoute,
    body: { company: 'G5', snapshotId: newId(), asOf: '2098-01-01', guids: [] },
  },
};

describe('the connector’s routes answer 401 to any call but the connector’s, before reading', () => {
  const RUN = testTag(8);
  const cipher = envelopeCipher(localKeyProvider(Buffer.alloc(32, 17).toString('base64')));
  /** Every read past the signature needs the cipher; a route that reached one would answer 503. */
  const deps = (): TallyRouteDeps => ({
    now: () => new Date(),
    keyValue: memoryKeyValue(),
    cipher: () => cipher,
    options: () => ({}),
  });
  let exec: Principal;
  let connectorId = '';

  beforeAll(async () => {
    exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
    const registered = await executeCommand(
      exec,
      { entityIds: [1, 2, 3, 4] },
      registerTallyConnector,
      { name: `G5 sweep ${RUN}`, key: newConnectorKey().key },
      { fieldCipher: cipher },
    );
    connectorId = registered.id;
    await executeCommand(exec, { entityIds: [1] }, mapTallyCompany, {
      connectorId,
      tallyCompany: `G5 sweep ${RUN}`,
      entityId: 1,
    });
  });

  afterAll(async () => {
    const [row] = await asMigrator(
      (m) => m<{ revoked: boolean }[]>`
        select revoked_at is not null as revoked from tally_connectors where id = ${connectorId}`,
    );
    if (row?.revoked === false) {
      await executeCommand(exec, { entityIds: [1, 2, 3, 4] }, revokeTallyConnector, {
        connectorId,
      });
    }
  });

  function request(
    folder: string,
    sign: { secret?: string; at?: Date; connector?: string } | null,
  ): Request {
    const spec = CONNECTOR_ROUTES[folder];
    if (spec === undefined) throw new Error(folder);
    const body = spec.body === undefined ? '' : JSON.stringify(spec.body);
    const headers = new Headers({ 'content-type': 'application/json', 'idempotency-key': newId() });
    if (sign !== null) {
      const timestamp = String(Math.floor((sign.at ?? new Date()).getTime() / 1000));
      headers.set(CONNECTOR_HEADERS.id, sign.connector ?? connectorId);
      headers.set(CONNECTOR_HEADERS.timestamp, timestamp);
      headers.set(
        CONNECTOR_HEADERS.signature,
        signConnectorRequest(
          sign.secret ?? newConnectorKey().key,
          spec.method,
          spec.path,
          timestamp,
          body,
        ),
      );
    }
    return new Request(`${ORIGIN}${spec.path}`, {
      method: spec.method,
      headers,
      ...(spec.method === 'POST' ? { body } : {}),
    });
  }

  it('names a route for each connector route of the inventory', () => {
    expect(Object.keys(CONNECTOR_ROUTES).sort()).toEqual(
      Object.entries(PHASE5_ROUTES)
        .filter(([, r]) => r.auth === 'connector')
        .map(([f]) => f)
        .sort(),
    );
  });

  it.each(Object.keys(CONNECTOR_ROUTES))(
    '%s: unsigned, stale, unknown or forged under a real connector’s id, each 401',
    async (folder) => {
      const spec = CONNECTOR_ROUTES[folder];
      if (spec === undefined) throw new Error(folder);
      const unsigned = request(folder, null);
      expect((await spec.route(unsigned, deps())).status).toBe(401);
      expect(unsigned.bodyUsed).toBe(false);
      const stale = request(folder, { at: new Date(Date.now() - 3_600_000) });
      expect((await spec.route(stale, deps())).status).toBe(401);
      expect(stale.bodyUsed).toBe(false);
      const unknown = request(folder, { connector: newId() });
      expect((await spec.route(unknown, deps())).status).toBe(401);
      // A real connector's id under a key that is not its own: refused before any of its reads.
      const forged = request(folder, {});
      const answer = await spec.route(forged, deps());
      expect(answer.status).toBe(401);
      const text = await answer.text();
      expect(text).not.toContain(connectorId);
    },
  );
});

describe('a payment reminder’s QR address draws only the picture it was signed for', () => {
  const SECRET = 'phase five sweep button phrase';
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.WHATSAPP_BUTTON_SECRET;
    process.env.WHATSAPP_BUTTON_SECRET = SECRET;
  });
  afterEach(() => {
    if (saved === undefined) Reflect.deleteProperty(process.env, 'WHATSAPP_BUTTON_SECRET');
    else process.env.WHATSAPP_BUTTON_SECRET = saved;
  });

  const qr = async (token: string) => {
    const { GET } = await import('../src/app/api/v1/pay/qr/[token]/route');
    return GET(new Request(`${ORIGIN}/api/v1/pay/qr/${token}`), {
      params: Promise.resolve({ token }),
    });
  };
  const tokenOf = (secret: string) =>
    new URL(
      upiQrUrl(ORIGIN, secret, 'upi://pay?pa=shakti@upi&pn=Shakti&am=1.00&cu=INR', new Date()),
    ).pathname
      .split('/')
      .at(-1) ?? '';

  it('answers a signed address with a PNG and nothing else', async () => {
    const response = await qr(tokenOf(SECRET));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it('answers 404 to an address signed with another secret, altered, or with no secret set', async () => {
    expect((await qr(tokenOf('another sweep phrase'))).status).toBe(404);
    const token = tokenOf(SECRET);
    expect((await qr(`${token.slice(0, -2)}xx`)).status).toBe(404);
    expect((await qr('not.a.token')).status).toBe(404);
    Reflect.deleteProperty(process.env, 'WHATSAPP_BUTTON_SECRET');
    expect((await qr(token)).status).toBe(404);
  });
});

describe('each Phase 5 worker route refuses a call without QStash’s signature', () => {
  // Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
  const CURRENT_KEY = 'phase-five-sweep-current-signing-key';
  const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];
  const saved = new Map<string, string | undefined>();
  beforeEach(() => {
    for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
    process.env.QSTASH_TOKEN = 'phase-five-sweep-token';
    process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
    process.env.QSTASH_NEXT_SIGNING_KEY = 'phase-five-sweep-next-signing-key';
    process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  });
  afterEach(() => {
    for (const [name, value] of saved) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  });

  const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');
  function sign(body: string, key: string, address: string): string {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const claims = base64url(
      JSON.stringify({
        iss: 'Upstash',
        sub: address,
        iat: now,
        nbf: now,
        exp: now + 300,
        jti: newId(),
        body: createHash('sha256').update(body).digest('base64url'),
      }),
    );
    const signature = createHmac('sha256', key).update(`${header}.${claims}`).digest('base64url');
    return `${header}.${claims}.${signature}`;
  }

  const WORKER_MODULES: Readonly<
    Record<string, () => Promise<{ POST: (request: Request) => Promise<Response> }>>
  > = {
    'workers/finance/reminders': () => import('../src/app/api/v1/workers/finance/reminders/route'),
    'workers/finance/payments-due': () =>
      import('../src/app/api/v1/workers/finance/payments-due/route'),
    'workers/hr/incentives/close': () =>
      import('../src/app/api/v1/workers/hr/incentives/close/route'),
  };

  const WORKERS = Object.entries(PHASE5_ROUTES)
    .filter(([, r]) => r.auth === 'qstash')
    .map(([folder]) => folder);

  it.each(WORKERS)(
    '%s: no signature, another key or another route’s address, each 401',
    async (folder) => {
      const route = await WORKER_MODULES[folder]?.();
      if (route === undefined) throw new Error(`no module named for ${folder}`);
      const address = `http://localhost:3000/api/v1/${folder}`;
      const body = '{}';
      const call = (signature?: string) => {
        const headers = new Headers({ 'content-type': 'application/json' });
        if (signature !== undefined) headers.set('upstash-signature', signature);
        return route.POST(new Request(address, { method: 'POST', headers, body }));
      };
      expect((await call()).status).toBe(401);
      expect((await call(sign(body, 'some-other-signing-key', address))).status).toBe(401);
      expect(
        (await call(sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/elsewhere')))
          .status,
      ).toBe(401);
    },
  );
});

// ---- pages -----------------------------------------------------------------------------------------

describe('every Phase 5 page guards itself as the inventory says (point 4)', () => {
  it('lists every page of the phase’s folders under (bos)', () => {
    const found = foldersWith(BOS, 'page.tsx').filter((f) =>
      PHASE5_PAGE_FOLDERS.some((p) => f === p || f.startsWith(`${p}/`)),
    );
    expect(found).toEqual(Object.keys(PHASE5_PAGES).sort());
  });

  const grants = (list: readonly PermissionGrant[] | undefined) =>
    (list ?? []).map((x) => `${x.key}:${x.scope}`).sort();

  it.each(Object.keys(PHASE5_PAGES))('%s', (folder) => {
    const page = PHASE5_PAGES[folder];
    if (page === undefined) throw new Error(folder);
    const source = readFileSync(join(BOS, folder, 'page.tsx'), 'utf8');
    if (page.leadsOn === true) {
      // An address of before reads nothing: the page it leads to has the guard.
      expect(source).toMatch(/^ {2}redirect\(/m);
      expect(source).not.toMatch(/actions\/|@shakti\/domain/);
      return;
    }
    // The guard: screenAccess() with the menu item's grants, before anything else is read.
    const named = /screenAccess\(\s*(?:\[\s*\.\.\.)?navRequires\('([a-z-]+)'\)/.exec(source)?.[1];
    expect({ folder, nav: named }).toEqual({ folder, nav: page.nav });
    expect(grants(navRequires(page.nav))).toEqual(grants(page.requires));
    if (page.anyOf === undefined) {
      // A page that asks one of its menu item's alternatives outright needs no check after it.
      const menu = grants(navAnyOf(page.nav));
      if (menu.length > 0) expect(grants(page.also).some((x) => menu.includes(x))).toBe(true);
    } else {
      expect(grants(navAnyOf(page.nav))).toEqual(grants(page.anyOf));
    }
    if ((page.anyOf ?? []).length > 0) {
      expect(source).toMatch(
        new RegExp(
          `if \\(!navAnyOf\\('${page.othersTo ?? page.nav}'\\)\\.some\\(\\(g\\) => can\\(g\\.key, g\\.scope\\)\\)\\) notFound\\(\\);`,
        ),
      );
    }
    for (const also of page.also ?? []) {
      expect(source).toContain(`{ key: '${also.key}', scope: '${also.scope}' }`);
    }
  });
});
