import {
  SYSTEM_MATRIX,
  tallyConnectorReleaseUrl,
  type Principal,
  type TallyConnectorDto,
} from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { withRequestContext } from '@shakti/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/command/execute';
import { mapTallyCompany, registerTallyConnector } from '../../src/commands/tally/connectors';
import { recordTallyHeartbeat } from '../../src/commands/tally/ingest';
import { publishTallyRelease } from '../../src/commands/tally/releases';
import { listTallyReleases, readLatestTallyRelease } from '../../src/queries/tally/releases';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { newConnectorKey } from '../../src/tally/connector-key';

// TC4 the connector's releases on real Postgres (docs/03-roadmap-appendix/phase5.md §9.2, §13): an
// Executive publishes a release, newer than every one before it and only at its GitHub release
// address, audited; nobody else may; the connector reads the latest one and nothing else; its
// heartbeat reports an update that failed, and a later heartbeat with none clears it.

const cipher = envelopeCipher(localKeyProvider(Buffer.alloc(32, 11).toString('base64')));
const RUN = testTag(8);
const COMPANY = `TC4 ${RUN} Shakti Supreme`;
const SHA = 'cd'.repeat(32);
const SIGNATURE = Buffer.alloc(64, 3).toString('base64');
const published: string[] = [];
let exec: Principal;
let connector: TallyConnectorDto;

/** Versions newer than any an earlier run published: the run's seconds, plus `step`. */
const BASE_SECONDS = Math.floor(Date.now() / 1000);
function version(step: number): string {
  const s = BASE_SECONDS + step;
  return `2.${String(Math.floor(s / 1_000_000))}.${String(s % 1_000_000)}`;
}
const input = (v: string, overrides: Record<string, string> = {}) => ({
  version: v,
  url: tallyConnectorReleaseUrl(v),
  sha256: SHA,
  signature: SIGNATURE,
  ...overrides,
});

function connectorPrincipal(): Principal {
  return {
    id: connector.id,
    kind: 'system',
    roleKey: 'system:tally_connector',
    entityIds: [1],
    permissions: [...SYSTEM_MATRIX['system:tally_connector']],
  };
}

async function failure(
  promise: Promise<unknown>,
): Promise<{ code: string | undefined; reason: unknown }> {
  try {
    await promise;
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: unknown } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected the call to fail');
}

const publish = async (
  principal: Principal,
  v: string,
  overrides = {},
  entityIds = [1, 2, 3, 4],
) => {
  const out = await executeCommand(
    principal,
    { entityIds },
    publishTallyRelease,
    input(v, overrides),
  );
  published.push(out.id);
  return out;
};

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  connector = await executeCommand(
    exec,
    { entityIds: [1, 2, 3, 4] },
    registerTallyConnector,
    { name: `TC4 test ${RUN}`, key: newConnectorKey().key },
    { drawnFor: undefined, fieldCipher: cipher },
  );
  connector = await executeCommand(exec, { entityIds: [1] }, mapTallyCompany, {
    connectorId: connector.id,
    tallyCompany: COMPANY,
    entityId: 1,
  });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`delete from tally_connector_update_reports where connector_id = ${connector.id}`;
    if (published.length > 0) {
      await m`delete from tally_connector_releases where id = any (${published}::uuid[])`;
    }
  });
  await closeDb();
});

describe('tally.release.publish', () => {
  it('an Executive publishes a release, audited, and lists it newest first', async () => {
    const first = await publish(exec, version(0));
    expect(first).toMatchObject({
      version: version(0),
      url: tallyConnectorReleaseUrl(version(0)),
      sha256: SHA,
      signature: SIGNATURE,
    });
    // A hash pasted in capitals is stored in lowercase, as the connector compares it.
    const second = await publish(exec, version(1), { sha256: SHA.toUpperCase() });
    expect(second.sha256).toBe(SHA);
    const listed = await withRequestContext(exec, { entityIds: [1] }, (ctx) =>
      listTallyReleases(ctx),
    );
    expect(listed.map((r) => r.id).slice(0, 2)).toEqual([second.id, first.id]);
    expect(listed[0]?.publishedBy).not.toBeNull();
    const [audit] = await asMigrator(
      (m) => m<{ command: string; after_json: Record<string, unknown> }[]>`
        select command, after_json from audit_logs
         where aggregate_type = 'tally_connector_release' and aggregate_id = ${first.id}
           and outcome = 'ok'`,
    );
    expect(audit).toMatchObject({
      command: 'tally.release.publish',
      after_json: { releaseVersion: version(0), sha256: SHA },
    });
  });

  it('refuses a version that is not newer than every release published', async () => {
    for (const v of [version(1), version(0)]) {
      expect(await failure(publish(exec, v))).toEqual({
        code: 'conflict',
        reason: 'tally_release_not_newer',
      });
    }
  });

  it('refuses any address but the release’s own on the repository’s GitHub page', async () => {
    for (const url of [
      'https://example.com/shakti-tally-connector.exe',
      tallyConnectorReleaseUrl(version(9)),
      `${tallyConnectorReleaseUrl(version(2))}?x=1`,
    ]) {
      expect((await failure(publish(exec, version(2), { url }))).code).toBe('validation_failed');
    }
    expect((await failure(publish(exec, version(2), { signature: 'abc' }))).code).toBe(
      'validation_failed',
    );
  });

  it('refuses an Executive acting in one company: a release serves every company', async () => {
    for (const entityIds of [[1], [2], [1, 2, 3]]) {
      expect(await failure(publish(exec, version(3), {}, entityIds))).toEqual({
        code: 'forbidden',
        reason: 'tally_needs_all_companies',
      });
    }
  });

  it('refuses every role without admin.integrations.write, an agent and the connector', async () => {
    for (const principal of [
      principalFor('general_manager', [1, 2, 3, 4]),
      principalFor('accounts', [1, 2, 3, 4]),
      principalFor('agent:chief', [1, 2, 3, 4]),
      principalFor('system:workers', [1, 2, 3, 4]),
      connectorPrincipal(),
    ]) {
      expect((await failure(publish(principal, version(3)))).code).toBe('forbidden');
    }
  });
});

describe('the connector’s reads and its update report', () => {
  it('the connector reads the latest release, and a person may not ask for it that way', async () => {
    const latest = await withRequestContext(connectorPrincipal(), { entityIds: [1] }, (ctx) =>
      readLatestTallyRelease(ctx),
    );
    expect(latest?.version).toBe(version(1));
    expect(latest?.url).toBe(tallyConnectorReleaseUrl(version(1)));
    await expect(
      withRequestContext(exec, { entityIds: [1] }, (ctx) => readLatestTallyRelease(ctx)),
    ).rejects.toThrow();
  });

  it('the heartbeat stores an update that failed, and clears it when none is reported', async () => {
    const heartbeat = (update?: { version: string; problem: 'no_heartbeat' }) => ({
      heartbeat: {
        connectorVersion: '0.1.0',
        tallyVersion: 'TallyPrime 5.0',
        companies: [{ name: COMPANY, lastAlterId: 0, reachable: true }],
        queueDepth: 0,
        ...(update === undefined ? {} : { update }),
      },
    });
    const stored = () =>
      asMigrator(
        (m) => m<{ version: string; problem: string }[]>`
          select version, problem from tally_connector_update_reports
           where connector_id = ${connector.id}`,
      );
    await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      recordTallyHeartbeat,
      heartbeat({ version: '0.2.0', problem: 'no_heartbeat' }),
    );
    expect(await stored()).toEqual([{ version: '0.2.0', problem: 'no_heartbeat' }]);
    await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      recordTallyHeartbeat,
      heartbeat(),
    );
    expect(await stored()).toEqual([]);
  });
});
