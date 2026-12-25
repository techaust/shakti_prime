// The field app's phone, played by a small scripted client that speaks `@shakti/contracts`' sync
// protocol as the app does (G4, docs/runs/phase4/g4-phase4-exit.md point 2): a key pair made at
// test time, a person's phone signed in through the auth module's own device store, its bearer
// and refresh tokens, the routes' dependencies, and an outbox of commands with client ids, one
// idempotency key each, a cursor and batches of 100. It never imports apps/field: the import
// fences keep the apps apart, and the app's own engine is proved by its jest suites.
import {
  ErrorEnvelope,
  SyncPullResponse,
  SyncPushResponse,
  type Principal,
  type StaffRoleKey,
  type SyncChange,
  type SyncCommand,
  type SyncCommandResult,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import { principalFor } from '@shakti/db/testing';
import type { KeyValue, Logger } from '@shakti/domain';
import type { Auth } from '../../src/auth/create-auth';
import { authDeviceStore } from '../../src/auth/mobile-devices';
import { parseMobileKeys, type MobileKeys } from '../../src/auth/mobile-keys';
import type { MobileRouteDeps } from '../../src/auth/mobile-routes';
import {
  newRefreshToken,
  refreshTokenHash,
  signMobileAccessToken,
} from '../../src/auth/mobile-tokens';
import type { Env } from '../../src/realtime/keys';
import { syncPullRoute, syncPushRoute, type SyncRouteDeps } from '../../src/sync/routes';

export const FIELD_ISSUER = 'http://localhost:3000';
export const FIELD_APP_VERSION = '1.0.0';
/** Below `FIELD_MIN_APP_VERSION`'s default: an app that must update first. */
export const FIELD_OLD_APP_VERSION = '0.9.0';
/** The most commands the app sends in one push (`SyncPushRequest`). */
export const FIELD_PUSH_BATCH = 100;

/** The field app's key pair, made at test time, and the environment that names it. */
export interface FieldKeys {
  env: Env;
  keys: MobileKeys;
}

export async function fieldKeys(issuer = FIELD_ISSUER): Promise<FieldKeys> {
  const { exportJWK, generateKeyPair } = await import('jose');
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = await exportJWK(privateKey);
  const env: Env = {
    BETTER_AUTH_URL: issuer,
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify(jwk),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }),
  };
  const keys = await parseMobileKeys(env);
  if (keys === undefined) throw new Error('no key pair');
  return { env, keys };
}

/** The mobile routes' dependencies; the bearer routes never reach the auth instance. */
export function fieldMobileDeps(
  field: FieldKeys,
  keyValue: KeyValue,
  logger: Logger,
  overrides: Partial<MobileRouteDeps> = {},
): MobileRouteDeps {
  return {
    auth: undefined as unknown as Auth,
    keyValue,
    devices: authDeviceStore,
    grants: loadUserGrants,
    profile: () => Promise.reject(new Error('the profile is not read here')),
    logger,
    env: field.env,
    ...overrides,
  };
}

export function fieldSyncDeps(
  field: FieldKeys,
  keyValue: KeyValue,
  logger: Logger,
  overrides: Partial<MobileRouteDeps> = {},
): SyncRouteDeps {
  return {
    ...fieldMobileDeps(field, keyValue, logger, overrides),
    executeOptions: (meta) => ({ drawnFor: undefined, client: meta.client ?? {} }),
  };
}

/** A person's phone signed in: its bearer, its refresh token and the person as a principal. */
export interface SignedInPhone {
  userId: string;
  deviceId: string;
  roleKey: StaffRoleKey;
  entityIds: number[];
  token: string;
  refreshToken: string;
  principal: Principal;
}

/** Signs a phone of `userId` in through the device store, with a bearer signed by `field`. */
export async function signInPhone(
  field: FieldKeys,
  person: { userId: string; roleKey: StaffRoleKey; entityIds: readonly number[] },
  issuer = FIELD_ISSUER,
): Promise<SignedInPhone> {
  const deviceId = crypto.randomUUID();
  const refreshToken = newRefreshToken();
  const now = new Date();
  await authDeviceStore.signIn({
    userId: person.userId,
    device: { deviceId, platform: 'android', appVersion: FIELD_APP_VERSION },
    refreshHash: refreshTokenHash(refreshToken),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    now,
  });
  const token = await bearerFor(field, { ...person, deviceId }, issuer);
  return {
    userId: person.userId,
    deviceId,
    roleKey: person.roleKey,
    entityIds: [...person.entityIds],
    token,
    refreshToken,
    principal: principalFor(person.roleKey, person.entityIds, { id: person.userId }),
  };
}

/**
 * A bearer for any person and phone, signed by `field`'s key pair (or another's), for the site at
 * `issuer` (the suites' own address, or a measured server's `BETTER_AUTH_URL`).
 */
export async function bearerFor(
  field: Pick<FieldKeys, 'keys'>,
  claims: { userId: string; deviceId: string; roleKey: StaffRoleKey; entityIds: readonly number[] },
  issuer = FIELD_ISSUER,
): Promise<string> {
  const access = await signMobileAccessToken(
    {
      userId: claims.userId,
      deviceId: claims.deviceId,
      roleKey: claims.roleKey,
      entityIds: [...claims.entityIds],
    },
    field.keys,
    { issuer, now: new Date(Date.now() + 1000) },
  );
  return access.token;
}

const reasonOf = (body: unknown): unknown =>
  ErrorEnvelope.safeParse(body).data?.error.details?.reason;

let address = 0;
/** A client address of its own per call, so no per-address cap is met across a suite. */
export const fieldAddress = (): string =>
  `10.44.${String(Math.floor(address / 250) % 250)}.${String((address++ % 250) + 1)}`;

/** The headers the app sends with its bearer. */
export function fieldHeaders(
  token: string | null,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    'x-app-version': FIELD_APP_VERSION,
    'x-forwarded-for': fieldAddress(),
    ...extra,
  };
}

/** One command the phone recorded offline, before it is sent. */
export interface RecordedCommand extends SyncCommand {
  /** The project the command belongs to, for the script's own checks. */
  projectId?: string;
}

/** What one push answered: per batch, the HTTP status and the results in the order sent. */
export interface PushRound {
  results: SyncCommandResult[];
  batches: { status: number; sent: number }[];
}

/**
 * The scripted phone: an outbox it records commands into (each with the record's client id, its
 * own idempotency key and the time the person acted), a cursor from its last pull, and the
 * records it holds by collection and id, as the app's database holds them.
 */
export class FieldPhone {
  readonly outbox: RecordedCommand[] = [];
  cursor: string | undefined;
  readonly held = new Map<string, Record<string, unknown>>();

  constructor(
    readonly phone: SignedInPhone,
    private readonly deps: () => SyncRouteDeps,
  ) {}

  /** Records a command offline: answered only when a push sends it. */
  record(
    name: string,
    id: string,
    input: Record<string, unknown>,
    clientTime: Date,
    projectId?: string,
  ): RecordedCommand {
    const command: RecordedCommand = {
      id,
      name,
      input,
      idempotencyKey: crypto.randomUUID(),
      clientTime: clientTime.toISOString(),
      ...(projectId === undefined ? {} : { projectId }),
    };
    this.outbox.push(command);
    return command;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return fieldHeaders(this.phone.token, extra);
  }

  /** One pull request from the phone's cursor, answered by the real route. */
  async pullPage(limit?: number): Promise<{ status: number; body: unknown }> {
    const url = new URL(`${FIELD_ISSUER}/api/v1/sync/pull`);
    if (this.cursor !== undefined) url.searchParams.set('since', this.cursor);
    if (limit !== undefined) url.searchParams.set('limit', String(limit));
    const response = await syncPullRoute(
      new Request(url, { headers: this.headers() }),
      this.deps(),
    );
    return { status: response.status, body: (await response.json()) as unknown };
  }

  /** How many times the server answered the cursor as expired and the phone loaded afresh. */
  reloads = 0;

  /**
   * Pulls until nothing is left, applying each change to what the phone holds. A cursor the
   * server answers as expired (its working set changed shape, or it is past its days) is
   * dropped with everything the phone holds, and the phone loads everything again, as the app does.
   */
  async pull(limit?: number): Promise<SyncChange[]> {
    const changes: SyncChange[] = [];
    for (let page = 0; page < 200; page += 1) {
      const { status, body } = await this.pullPage(limit);
      if (status === 400 && this.cursor !== undefined && reasonOf(body) === 'cursor_expired') {
        this.cursor = undefined;
        this.held.clear();
        this.reloads += 1;
        changes.length = 0;
        continue;
      }
      if (status !== 200)
        throw new Error(`pull answered ${String(status)}: ${JSON.stringify(body)}`);
      const parsed = SyncPullResponse.parse(body);
      for (const change of parsed.changes) {
        const key = `${change.collection}:${change.id}`;
        if (change.op === 'upsert') this.held.set(key, change.record);
        else this.held.delete(key);
      }
      changes.push(...parsed.changes);
      this.cursor = parsed.nextCursor;
      if (!parsed.hasMore) return changes;
    }
    throw new Error('the pull never finished');
  }

  /** Sends one batch with its own idempotency key; the answer as the route gave it. */
  async pushBatch(
    commands: readonly RecordedCommand[],
    batchKey: string,
  ): Promise<{ status: number; body: unknown }> {
    // What the app sends: the command alone, without the script's own note of its project.
    const sent: SyncCommand[] = commands.map((c) => ({
      id: c.id,
      name: c.name,
      input: c.input,
      idempotencyKey: c.idempotencyKey,
      clientTime: c.clientTime,
    }));
    const response = await syncPushRoute(
      new Request(`${FIELD_ISSUER}/api/v1/sync/push`, {
        method: 'POST',
        headers: this.headers({ 'content-type': 'application/json', 'idempotency-key': batchKey }),
        body: JSON.stringify({ commands: sent }),
      }),
      this.deps(),
    );
    return { status: response.status, body: (await response.json()) as unknown };
  }

  /**
   * Sends the whole outbox in order, in batches of `FIELD_PUSH_BATCH`. `loseAnswerOf` names the
   * batches (counted from 1) whose answer never reaches the phone: the same batch, with the same
   * key, is sent again, as the app does after a lost answer. Every command answered is taken out
   * of the outbox, held ones too (they wait in Changes to check on the phone).
   */
  async push(options: { loseAnswerOf?: readonly number[] } = {}): Promise<PushRound> {
    const round: PushRound = { results: [], batches: [] };
    let batchNo = 0;
    while (this.outbox.length > 0) {
      batchNo += 1;
      const batch = this.outbox.slice(0, FIELD_PUSH_BATCH);
      const key = crypto.randomUUID();
      let answer = await this.pushBatch(batch, key);
      if (options.loseAnswerOf?.includes(batchNo) === true) {
        round.batches.push({ status: answer.status, sent: batch.length });
        answer = await this.pushBatch(batch, key);
      }
      round.batches.push({ status: answer.status, sent: batch.length });
      if (answer.status !== 200) {
        throw new Error(`push answered ${String(answer.status)}: ${JSON.stringify(answer.body)}`);
      }
      round.results.push(...SyncPushResponse.parse(answer.body).results);
      this.outbox.splice(0, batch.length);
    }
    return round;
  }
}
