import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Every `/api/v1` route that takes a body either refuses a body that does not say it is JSON
 * (`refuseNonJson()`, a 415, SR1-L9 and part two's review item 9, ASVS 13.1.5 and 13.2.5) or is
 * listed below as exempt with its reason. A new route fails this test until it is listed: a JSON
 * route with the suite file that holds its 415 case, and the handler that case itself calls.
 */

const API = join(import.meta.dirname, 'app/api/v1');
const WEB = join(import.meta.dirname, '..');

interface JsonRoute {
  /** The function the route file hands the request to. */
  handler: string;
  /** The suite, from `apps/web`, whose case sends it another content type and expects 415. */
  suite: string;
}

const JSON_ROUTES: Readonly<Record<string, JsonRoute>> = {
  'auth/mobile/token/route.ts': { handler: 'mobileTokenRoute', suite: 'tests/mobile-auth.test.ts' },
  'auth/mobile/refresh/route.ts': {
    handler: 'mobileRefreshRoute',
    suite: 'tests/mobile-auth.test.ts',
  },
  'auth/mobile/second-factor/route.ts': {
    handler: 'mobileSecondFactorRoute',
    suite: 'tests/mobile-auth.test.ts',
  },
  'auth/mobile/revoke/route.ts': {
    handler: 'mobileRevokeRoute',
    suite: 'tests/mobile-auth.test.ts',
  },
  'auth/mobile/check/route.ts': {
    handler: 'mobileCheckRoute',
    suite: 'tests/mobile-auth.test.ts',
  },
  'auth/mobile/push-token/route.ts': {
    handler: 'mobilePushTokenRoute',
    suite: 'tests/field-push.test.ts',
  },
  'sync/push/route.ts': { handler: 'syncPushRoute', suite: 'tests/sync.test.ts' },
  'ingest/leads/route.ts': { handler: 'ingestLeadRoute', suite: 'tests/lead-ingest.test.ts' },
  'attendance/check-in/route.ts': {
    handler: 'checkInRoute',
    suite: 'tests/attendance-expenses.test.ts',
  },
  'expenses/route.ts': { handler: 'expensesRoute', suite: 'tests/attendance-expenses.test.ts' },
  'files/presign/route.ts': { handler: 'presignRoute', suite: 'tests/files.test.ts' },
  'files/[id]/complete/route.ts': { handler: 'completeRoute', suite: 'tests/files.test.ts' },
  'ask/route.ts': { handler: 'askRoute', suite: 'tests/ask-route.test.ts' },
  'voice/session/route.ts': {
    handler: 'startVoiceSessionRoute',
    suite: 'src/voice/handlers.test.ts',
  },
  'voice/token/route.ts': {
    handler: 'refreshVoiceTokenRoute',
    suite: 'src/voice/handlers.test.ts',
  },
  'voice/recording/route.ts': {
    handler: 'voiceRecordingRoute',
    suite: 'tests/voice-recording.test.ts',
  },
  'voice/recording/complete/route.ts': {
    handler: 'voiceRecordingCompleteRoute',
    suite: 'tests/voice-recording.test.ts',
  },
  'voice/command/route.ts': { handler: 'voiceCommandRoute', suite: 'src/voice/command.test.ts' },
  'realtime/token/route.ts': {
    handler: 'issueRealtimeToken',
    suite: 'src/realtime/handlers.test.ts',
  },
  'connector/tally/batches/route.ts': {
    handler: 'tallyBatchRoute',
    suite: 'tests/tally-connector.test.ts',
  },
  'connector/tally/snapshot/route.ts': {
    handler: 'tallySnapshotRoute',
    suite: 'tests/tally-connector.test.ts',
  },
  'connector/tally/heartbeat/route.ts': {
    handler: 'tallyHeartbeatRoute',
    suite: 'tests/tally-connector.test.ts',
  },
  'admin/integrations/replay/route.ts': {
    handler: 'postIntegrationReplay',
    suite: 'tests/integration-health.test.ts',
  },
};

const VENDOR = "a vendor's webhook: the vendor sets the body's type, and its signature is checked";

/** Folders whose routes take a body but are not JSON routes, with the reason. */
const EXEMPT_FOLDERS: Readonly<Record<string, string>> = {
  'workers/': "a QStash worker: QStash's signature over the body is checked before it is read",
};

/** Routes that take a body but are not JSON routes, with the reason. */
const EXEMPT: Readonly<Record<string, string>> = {
  'files/local/[token]/route.ts': "the development store's stand-in for S3: the file's own bytes",
  'webhooks/exotel/call-status/route.ts': VENDOR,
  'webhooks/exotel/incoming/[secret]/route.ts': VENDOR,
  'webhooks/google/leadform/route.ts': VENDOR,
  'webhooks/livekit/route.ts': VENDOR,
  'webhooks/meta/leadgen/route.ts': VENDOR,
  'webhooks/meta/whatsapp/route.ts': VENDOR,
};

/** Every route file under `app/api/v1`, by its path there. */
function routeFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === 'route.ts') out.push(relative(API, path).split('\\').join('/'));
    }
  };
  walk(API);
  return out.sort();
}

/** Whether the route file exports a handler for a method that takes a body. */
function takesBody(source: string): boolean {
  return /export (?:async )?(?:function|const) (?:POST|PUT|PATCH)\b/.test(source);
}

/**
 * Whether one test case of the suite both sends the handler a request and expects a 415, its title
 * and comments left out. The case may name the handler itself or a function of the suite that
 * calls it (`refresh()`), and the 415 itself or a constant of the suite that holds it.
 */
function hasCaseOf415(suite: string, handler: string): boolean {
  const file = ts.createSourceFile('suite.ts', suite, ts.ScriptTarget.Latest, true);
  const printer = ts.createPrinter({ removeComments: true });
  const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, file);
  const senders = [handler];
  const refusals = ['415'];
  const cases: string[] = [];
  const holds = (code: string, names: readonly string[]) =>
    new RegExp(`\\b(?:${names.join('|')})\\b`).test(code);
  const visit = (node: ts.Node) => {
    if (
      ts.isFunctionDeclaration(node) &&
      node.name &&
      node.body &&
      holds(print(node.body), [handler])
    )
      senders.push(node.name.text);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const { initializer } = node;
      const code = print(initializer);
      if (ts.isArrowFunction(initializer) && holds(code, [handler])) senders.push(node.name.text);
      if (ts.isObjectLiteralExpression(initializer) && holds(code, ['415']))
        refusals.push(node.name.text);
    }
    if (ts.isCallExpression(node) && /^it\b/.test(node.expression.getText()) && node.arguments[1])
      cases.push(print(node.arguments[1]));
    ts.forEachChild(node, visit);
  };
  visit(file);
  return cases.some((code) => holds(code, senders) && holds(code, refusals));
}

describe('every JSON route answers 415 to another content type (ASVS 13.1.5, 13.2.5)', () => {
  const routes = routeFiles().filter((path) => takesBody(readFileSync(join(API, path), 'utf8')));
  const exemptFolder = (path: string) =>
    Object.keys(EXEMPT_FOLDERS).some((folder) => path.startsWith(folder));

  it('names every route that takes a body: a JSON route or an exempt one', () => {
    expect(routes.length).toBeGreaterThan(30);
    const unlisted = routes.filter(
      (path) =>
        JSON_ROUTES[path] === undefined && EXEMPT[path] === undefined && !exemptFolder(path),
    );
    expect(unlisted).toEqual([]);
    const gone = [...Object.keys(JSON_ROUTES), ...Object.keys(EXEMPT)].filter(
      (path) => !routes.includes(path),
    );
    expect(gone).toEqual([]);
    expect(routes.filter(exemptFolder).length).toBeGreaterThan(10);
  });

  it('takes a 415 only from a case that sends the handler a request', () => {
    const suite = `
      const NOT_JSON = { status: 415 };
      const post = () => two(new Request('http://localhost'));
      it('answers 415 to text', async () => { expect(await one()).toEqual(NOT_JSON); });
      it('is refused', async () => { expect((await post()).status).toBe(415); });
      it('answers 415 from three()', async () => {
        // three() answers 415
        expect((await three()).status).toBe(200);
      });`;
    expect(['one', 'two', 'three', 'four'].filter((h) => hasCaseOf415(suite, h))).toEqual([
      'one',
      'two',
    ]);
  });

  it('hands each JSON route to its handler, whose suite holds a 415 case for it', () => {
    for (const [path, route] of Object.entries(JSON_ROUTES)) {
      const source = readFileSync(join(API, path), 'utf8');
      expect({ path, names: source.includes(`${route.handler}(`) }).toEqual({ path, names: true });
      const suite = readFileSync(join(WEB, route.suite), 'utf8');
      expect({ path, suite: route.suite, sent: hasCaseOf415(suite, route.handler) }).toEqual({
        path,
        suite: route.suite,
        sent: true,
      });
    }
  });
});
