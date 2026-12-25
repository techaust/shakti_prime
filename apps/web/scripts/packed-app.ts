// Starts the two servers Amplify's adapter has packed (`.amplify`), outside the repository, where no
// package of it can be found, and asks them what a release needs of them: the health address, a page,
// an API route, what the proxy does with each, and one document printed by the packed Chromium. For
// `release-build.yml`, on a fresh database that is migrated and seeded. In apps/web, after
// `scripts/packed-build.ts`:
//   pnpm exec tsx scripts/packed-app.ts
// The app starts as a hosted one does, with made-up settings, and nothing of it leaves this machine:
// every service it knows by an address (S3, Redis, QStash, Sentry) is a stand-in here, and a call of
// any other name fails.
import { newId, type PdfRenderJob } from '@shakti/contracts';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { THIS_MACHINE } from '@shakti/db/project-address';
import { pageCount } from '../src/print/renderer';
import { SITE_ORIGIN } from '../src/hosting';

const APP_PORT = 3032;
const PROXY_PORT = 3033;
const STAND_IN_PORT = 3034;
const STAND_IN = `http://127.0.0.1:${String(STAND_IN_PORT)}`;
const PRINT = '/api/v1/workers/pdf/render';
const SIGNING_KEY = 'made-up-signing-key-of-one-packed-build';

/** Every address of a service the app calls, answered here; what was stored is kept for the check. */
function standIn(): Promise<{ server: Server; stored: Map<string, Buffer>; asked: string[] }> {
  const stored = new Map<string, Buffer>();
  const asked: string[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const path = decodeURIComponent((request.url ?? '').split('?')[0] ?? '');
      asked.push(`${request.method ?? ''} ${path}`);
      if (path.startsWith('/made-up-files-bucket/')) {
        const bytes = stored.get(path);
        if (request.method === 'PUT') stored.set(path, Buffer.concat(chunks));
        response.writeHead(request.method === 'PUT' || bytes !== undefined ? 200 : 404);
        response.end(request.method === 'GET' ? bytes : undefined);
        return;
      }
      // Redis over HTTP: one command, or a list of them (`/pipeline`), each with its result.
      const body = Buffer.concat(chunks).toString();
      const result = (command: unknown) => ({
        result: Array.isArray(command) && /^set$/i.test(String(command[0])) ? 'OK' : null,
      });
      const answer = path.endsWith('/pipeline')
        ? (JSON.parse(body) as unknown[]).map(result)
        : result(body.startsWith('[') ? JSON.parse(body) : undefined);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    });
  });
  return new Promise((ready) => {
    server.listen(STAND_IN_PORT, '127.0.0.1', () => {
      ready({ server, stored, asked });
    });
  });
}

/** A hosted runtime's settings, none of them real; the databases are this machine's. */
function settings(): Record<string, string> {
  const databases = Object.fromEntries(
    ['DATABASE_URL', 'DATABASE_URL_AUTH', 'DATABASE_URL_OUTBOX', 'DATABASE_URL_READER'].map(
      (name) => {
        const url = process.env[name] ?? '';
        if (url === '' || !THIS_MACHINE.has(new URL(url).hostname)) {
          throw new Error(`${name} must be a database on this machine`);
        }
        return [name, url];
      },
    ),
  );
  const key = { kty: 'EC', crv: 'P-256', x: 'made-up-point-x', y: 'made-up-point-y' };
  return {
    PATH: process.env.PATH ?? '',
    ...databases,
    DATABASE_CA_CERT: 'made up: no database here is hosted',
    BOS_HOSTING: 'amplify',
    BOS_ENVIRONMENT: 'production',
    BETTER_AUTH_URL: SITE_ORIGIN,
    BETTER_AUTH_SECRET: 'made up for one packed build, and used nowhere else',
    TURNSTILE_SITE_KEY: 'made-up-site-key',
    TURNSTILE_SECRET_KEY: 'made-up-secret-key',
    UPSTASH_REDIS_REST_URL: STAND_IN,
    UPSTASH_REDIS_REST_TOKEN: 'made-up-token',
    QSTASH_URL: STAND_IN,
    QSTASH_TOKEN: 'made-up-token',
    QSTASH_CURRENT_SIGNING_KEY: SIGNING_KEY,
    QSTASH_NEXT_SIGNING_KEY: SIGNING_KEY,
    SENTRY_DSN: `http://madeupkey@127.0.0.1:${String(STAND_IN_PORT)}/1`,
    MAILER: 'ses',
    SES_FROM: 'made-up@example.com',
    BACKUP_BUCKET: 'made-up-backup-bucket',
    FILES_BUCKET: 'made-up-files-bucket',
    FILES_KMS_KEY_ID: 'alias/made-up-key',
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify({ ...key, d: 'made-up-private-part' }),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify(key),
    AWS_ENDPOINT_URL: STAND_IN,
    AWS_REGION: 'ap-south-1',
    AWS_ACCESS_KEY_ID: 'made-up',
    AWS_SECRET_ACCESS_KEY: 'made-up',
    // No name but this machine's leads anywhere: what would call out fails at once.
    NODE_USE_ENV_PROXY: '1',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    HTTP_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

/** A packed server, started as Amplify starts it; what it said is printed when a check fails. */
function start(folder: string, port: number, more: Record<string, string>) {
  const said: string[] = [];
  const child: ChildProcess = spawn(process.execPath, ['index.js'], {
    cwd: folder,
    env: {
      ...settings(),
      ...more,
      AWS_LAMBDA_HTTP_ENDPOINT: `127.0.0.1:${String(port)}`,
    } as unknown as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on('data', (text: Buffer) => said.push(text.toString()));
  }
  return { child, said, at: `http://127.0.0.1:${String(port)}` };
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  const gone = new Promise((done) => child.once('exit', done));
  child.kill();
  await gone;
}

async function answering(at: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (
      await fetch(at).then(
        () => true,
        () => false,
      )
    )
      return;
    await wait(500);
  }
  throw new Error(`${at} did not answer within 30 seconds`);
}

function expect(what: string, got: unknown, wanted: unknown): void {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) {
    throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`);
  }
  console.log(`ok  ${what}: ${JSON.stringify(got)}`);
}

/** The queue's signature for this address and body, as QStash makes it. */
function signed(body: string): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const text = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
    iss: 'Upstash',
    sub: `${SITE_ORIGIN}${PRINT}`,
    iat: now,
    nbf: now,
    exp: now + 300,
    jti: newId(),
    body: createHash('sha256').update(body).digest('base64url'),
  })}`;
  return `${text}.${createHmac('sha256', SIGNING_KEY).update(text).digest('base64url')}`;
}

const packed = resolve(import.meta.dirname, '..', '.amplify', 'compute');
if (!existsSync(packed)) throw new Error('no build is packed: run the adapter first');
const outside = mkdtempSync(join(tmpdir(), 'packed-app-'));
const services = await standIn();
const servers: ReturnType<typeof start>[] = [];
const run = (kind: 'default' | 'middleware', port: number, more: Record<string, string> = {}) => {
  const server = start(join(outside, kind), port, { TMPDIR: outside, ...more });
  servers.push(server);
  return server;
};
try {
  // Files and folders alone, as Amplify's own packing takes them: it leaves a link out.
  cpSync(packed, outside, {
    recursive: true,
    filter: (from) => !lstatSync(from).isSymbolicLink(),
  });
  const app = run('default', APP_PORT);
  await answering(`${app.at}/api/v1/health`);
  const health = (await (await fetch(`${app.at}/api/v1/health`)).json()) as {
    status: string;
    commit: string | null;
  };
  expect('the health address', health.status, 'ok');
  if ((process.env.BOS_COMMIT_SHA ?? '') !== '') {
    expect('the commit it was built from', health.commit, process.env.BOS_COMMIT_SHA);
  }
  const page = await fetch(`${app.at}/sign-in`);
  expect('a page', [page.status, (await page.text()).includes('</html>')], [200, true]);
  const me = await fetch(`${app.at}/api/v1/me`);
  expect(
    'an API route',
    [me.status >= 400 && me.status < 500, 'error' in ((await me.json()) as object)],
    [true, true],
  );

  const documentId = newId();
  const job: PdfRenderJob = {
    eventId: newId(),
    entityId: 1,
    target: { kind: 'document', documentType: 'company_letterhead_proof', documentId, version: 1 },
  };
  const body = JSON.stringify(job);
  const printed = await fetch(`${app.at}${PRINT}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'upstash-signature': signed(body) },
    body,
  });
  expect('a document printed', printed.status, 200);
  const pdf = [...services.stored].find(([path]) => path.includes(documentId))?.[1];
  expect(
    'its PDF',
    [pdf?.subarray(0, 5).toString(), pageCount(pdf ?? Buffer.alloc(0)) > 0],
    ['%PDF-', true],
  );

  const proxy = run('middleware', PROXY_PORT);
  await answering(`${proxy.at}/sign-in`);
  const toSignIn = await fetch(`${proxy.at}/leads`, { redirect: 'manual' });
  expect(
    'the proxy, for a screen with no sign-in',
    [toSignIn.status, toSignIn.headers.get('location')],
    [307, '/sign-in?returnTo=%2Fleads'],
  );
  await stop(proxy.child);
  const shut = run('middleware', PROXY_PORT, { BOS_SITE_SHUT: 'yes' });
  await answering(`${shut.at}/sign-in`);
  expect('the proxy while the site is shut', (await fetch(`${shut.at}/sign-in`)).status, 503);
} catch (error) {
  for (const { said } of servers) console.error(said.join('').split('\n').slice(-40).join('\n'));
  console.error('asked of the services:', services.asked);
  throw error;
} finally {
  await Promise.all(servers.map(({ child }) => stop(child)));
  services.server.close();
  rmSync(outside, { recursive: true, force: true });
}
