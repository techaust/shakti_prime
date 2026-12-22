// What the load seed keeps between its steps, on the machine that runs it and never in git
// (`tools/load/.out/`, ignored): the load accounts and their authenticator secret, the website keys
// it made, the catalogue and the fixtures of the quote scenario, and how far the volume has got.
// One file per target, so a local run never mixes with the staging copy.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `tools/load/.out/`, beside the scripts, whatever folder the command was started from. */
export const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.out');

export type LoadRole = 'caller' | 'converter' | 'importer';

export interface LoadAccount {
  role: LoadRole;
  email: string;
  name: string;
  userId: string;
  entityId: number;
  /** The authenticator app's secret, for the importer (a General Manager signs in with a code). */
  totpSecret?: string;
}

export interface LoadIngestKey {
  entityId: number;
  entityCode: string;
  keyId: string;
  /** The key itself, shown once when it was made. */
  key: string;
}

export interface ConverterFixture {
  email: string;
  entityId: number;
  /** The pump the leads were sized against: the load pump, which the quotes carry. */
  pumpId?: string;
  /** Sized leads of the converter, each with a tier, ready to be quoted. */
  opportunityIds: string[];
  /** A dealer customer of the converter, for the orders made without a quote. */
  dealerAccountId: string;
}

export interface LoadState {
  origin: string;
  emailDomain: string;
  /**
   * The first Executive the seed acts as, which names the database: a state kept from an earlier
   * database at the same address is refused, not applied to rows that are gone (review finding 9).
   */
  operatorId: string;
  accounts: LoadAccount[];
  ingestKeys: LoadIngestKey[];
  items: { pumpId: string; cableId: string } | null;
  converters: ConverterFixture[];
  volume: {
    ingested: number;
    imported: number;
    nextNumber: number;
    /** Companies whose Triage agent the seed switched off and has not switched on again. */
    triagePaused: number[];
  };
}

export function statePath(kind: 'local' | 'staging'): string {
  return join(OUT_DIR, `state-${kind}.json`);
}

export function emptyState(origin: string, emailDomain: string, operatorId: string): LoadState {
  return {
    origin,
    emailDomain,
    operatorId,
    accounts: [],
    ingestKeys: [],
    items: null,
    converters: [],
    // Numbers below a million are left to the k6 ingestion run (`scenarios/ingestion.js`).
    volume: { ingested: 0, imported: 0, nextNumber: 1_000_000, triagePaused: [] },
  };
}

/** The state of an earlier run against the same site and database, or a fresh one. */
export function readState(
  kind: 'local' | 'staging',
  origin: string,
  emailDomain: string,
  operatorId: string,
): LoadState {
  let text: string;
  try {
    text = readFileSync(statePath(kind), 'utf8');
  } catch {
    return emptyState(origin, emailDomain, operatorId);
  }
  const state = JSON.parse(text) as Partial<LoadState> & Pick<LoadState, 'origin' | 'emailDomain'>;
  if (state.origin !== origin || state.emailDomain !== emailDomain) {
    throw new Error(
      `${statePath(kind)} belongs to ${state.origin} with @${state.emailDomain}: move it aside first.`,
    );
  }
  if (state.operatorId !== operatorId) {
    throw new Error(
      `${statePath(kind)} was made on another database (another first Executive): move it aside first.`,
    );
  }
  // A file from before the Triage switch has no list of paused companies: none were paused.
  const volume = state.volume as Omit<LoadState['volume'], 'triagePaused'> &
    Partial<Pick<LoadState['volume'], 'triagePaused'>>;
  return {
    ...(state as LoadState),
    volume: { ...volume, triagePaused: volume.triagePaused ?? [] },
  };
}

export function writeState(kind: 'local' | 'staging', state: LoadState): void {
  writeJson(statePath(kind), state);
}

/** Writes a file only its owner may read: it holds keys, a secret or sessions. */
export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}
