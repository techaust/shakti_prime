import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SigningRefused, signExecutable } from '../packaging/sign-release';
import { verifyRelease } from '../src/release-signing';
import { tempDir } from './harness';
import { releaseKeys, sha256Of } from './release-host';

// TC4 the release workflow's signing (docs/03-roadmap-appendix/phase5.md §9.2): without the secret
// the release stops with a plain sentence; a key whose public half the connector does not hold, or
// one that is not Ed25519, is refused; otherwise the signature verifies as the connector verifies.
// The workflow's sign job installs nothing, so the script loads only Node's own modules and the
// connector's two key files, which load only Node's own modules too.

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

describe('the signing script stands alone', () => {
  const app = fileURLToPath(new URL('../', import.meta.url));
  const SCRIPT = join(app, 'packaging/sign-release.ts');

  /** Every file the script loads, by its path in the connector, following relative imports. */
  function loaded(): Map<string, string[]> {
    const files = new Map<string, string[]>();
    const queue = [SCRIPT];
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      const name = relative(app, file).replaceAll('\\', '/');
      if (files.has(name)) continue;
      const specifiers = [
        ...readFileSync(file, 'utf8').matchAll(/\bfrom\s+'([^']+)'|\bimport\(\s*'([^']+)'\s*\)/g),
      ].map((m) => m[1] ?? m[2] ?? '');
      files.set(name, specifiers);
      for (const specifier of specifiers) {
        if (specifier.startsWith('.')) queue.push(resolve(dirname(file), specifier));
      }
    }
    return files;
  }

  it('loads only Node’s own modules and the connector’s two key files', () => {
    const files = loaded();
    expect([...files.keys()].sort()).toEqual([
      'packaging/sign-release.ts',
      'src/release-key.ts',
      'src/release-signing.ts',
    ]);
    for (const [name, specifiers] of files) {
      for (const specifier of specifiers) {
        expect(
          specifier.startsWith('node:') || /^\.\.?\/[\w./-]+\.ts$/.test(specifier),
          `${name} imports ${specifier}`,
        ).toBe(true);
      }
    }
  });

  it('signs from a folder with nothing installed, as the sign job runs it', () => {
    const copy = tempDir();
    try {
      for (const name of loaded().keys()) {
        mkdirSync(dirname(join(copy.dir, name)), { recursive: true });
        writeFileSync(join(copy.dir, name), readFileSync(join(app, name)));
      }
      // The copy holds the test's key, as the build holds the owner's.
      writeFileSync(
        join(copy.dir, 'src/release-key.ts'),
        `export const RELEASE_PUBLIC_KEYS: readonly string[] = [${JSON.stringify(keys.publicPem)}];\n`,
      );
      const output = execFileSync(
        process.execPath,
        [join(copy.dir, 'packaging/sign-release.ts'), executable, '0.2.0'],
        {
          cwd: copy.dir,
          env: { PATH: process.env.PATH, TALLY_CONNECTOR_SIGNING_KEY: keyPem },
          encoding: 'utf8',
        },
      );
      expect(output).toContain('signed 0.2.0');
      const sha256 = readFileSync(`${executable}.sha256`, 'utf8').trim();
      const signature = readFileSync(`${executable}.sig`, 'utf8').trim();
      expect(sha256).toBe(sha256Of(Buffer.from('a release')));
      expect(verifyRelease([keys.publicPem], '0.2.0', sha256, signature)).toBe(true);
    } finally {
      copy.remove();
    }
  });
});
