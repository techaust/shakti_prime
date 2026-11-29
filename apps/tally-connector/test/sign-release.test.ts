import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SigningRefused, signExecutable } from '../packaging/sign-release';
import { verifyRelease } from '../src/release-signing';
import { tempDir } from './harness';
import { releaseKeys, sha256Of } from './release-host';

// TC4 the release workflow's signing (docs/03-roadmap-appendix/phase5.md §9.2): without the secret
// the release stops with a plain sentence; a key whose public half the connector does not hold, or
// one that is not Ed25519, is refused; otherwise the signature verifies as the connector verifies.

const keys = releaseKeys();
const keyPem = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
let dir: { dir: string; remove: () => void };
let executable: string;

beforeEach(() => {
  dir = tempDir();
  executable = join(dir.dir, 'shakti-tally-connector.exe');
  writeFileSync(executable, 'a release');
});

afterEach(() => {
  dir.remove();
});

describe('signing a release', () => {
  it('signs the version and the file’s SHA-256 so the connector verifies it', () => {
    const signed = signExecutable({
      executable,
      version: '0.2.0',
      keyPem,
      publicKeys: [keys.publicPem],
    });
    expect(signed.sha256).toBe(sha256Of(Buffer.from('a release')));
    expect(verifyRelease([keys.publicPem], '0.2.0', signed.sha256, signed.signature)).toBe(true);
    expect(verifyRelease([keys.publicPem], '0.2.1', signed.sha256, signed.signature)).toBe(false);
  });

  it('stops with a plain sentence when the secret is not set', () => {
    for (const missing of [undefined, '', '  ']) {
      expect(() =>
        signExecutable({ executable, version: '0.2.0', keyPem: missing, publicKeys: [] }),
      ).toThrow(/TALLY_CONNECTOR_SIGNING_KEY is not set/);
    }
  });

  it('refuses a key the connector does not hold, and one that is not Ed25519', () => {
    expect(() =>
      signExecutable({
        executable,
        version: '0.2.0',
        keyPem,
        publicKeys: [releaseKeys().publicPem],
      }),
    ).toThrow(/does not hold the public key/);
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(() =>
      signExecutable({ executable, version: '0.2.0', keyPem: rsa, publicKeys: [keys.publicPem] }),
    ).toThrow(SigningRefused);
    expect(() =>
      signExecutable({ executable, version: 'v2', keyPem, publicKeys: [keys.publicPem] }),
    ).toThrow(SigningRefused);
  });

  it('as the workflow runs it, without the secret, fails with the sentence and writes nothing', () => {
    const script = fileURLToPath(new URL('../packaging/sign-release.ts', import.meta.url));
    let stderr = '';
    try {
      execFileSync(process.execPath, [script, executable, '0.2.0'], {
        env: { ...process.env, TALLY_CONNECTOR_SIGNING_KEY: '' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      stderr = String((error as { stderr?: Buffer }).stderr ?? '');
    }
    expect(stderr).toMatch(/TALLY_CONNECTOR_SIGNING_KEY is not set/);
    expect(() => readFileSync(`${executable}.sig`)).toThrow();
  });
});
