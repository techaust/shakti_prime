// Signs a connector release (docs/03-roadmap-appendix/phase5.md §2 question 2, §9.2), in the
// release workflow's sign job (.github/workflows/tally-connector-release.yml), which installs
// nothing: this script loads only Node's own modules and the connector's two key files in `src`
// (test/sign-release.test.ts holds it to that).
//   node apps/tally-connector/packaging/sign-release.ts <executable> <version>
// with the Ed25519 private key, as PKCS#8 PEM, in the environment variable
// TALLY_CONNECTOR_SIGNING_KEY (the owner's secret in the GitHub environment
// tally-connector-release, never in the repository). It refuses a key whose public key the
// connector does not hold (src/release-key.ts), since no connector would install what it signs; then writes `<executable>.sha256` and `<executable>.sig` beside the file:
// its SHA-256 in hex, and the signature in base64 over the version and that SHA-256
// (src/release-signing.ts), verified before it is written.
import { createHash, createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { RELEASE_PUBLIC_KEYS } from '../src/release-key.ts';
import { signRelease, verifyRelease } from '../src/release-signing.ts';

export const SIGNING_KEY_ENV = 'TALLY_CONNECTOR_SIGNING_KEY';

/** A refusal with the sentence the workflow's log shows. */
export class SigningRefused extends Error {
  override name = 'SigningRefused';
}

function privateKey(pem: string): KeyObject {
  let key: KeyObject;
  try {
    key = createPrivateKey(pem);
  } catch {
    throw new SigningRefused(
      `${SIGNING_KEY_ENV} is not a private key in PEM. Make it again as the README's "Releases" says.`,
    );
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new SigningRefused(`${SIGNING_KEY_ENV} must be an Ed25519 key.`);
  }
  return key;
}

/** Signs `executable` as `version`; answers its SHA-256 and the signature. */
export function signExecutable(options: {
  executable: string;
  version: string;
  keyPem: string | undefined;
  publicKeys: readonly string[];
}): { sha256: string; signature: string } {
  if (options.keyPem === undefined || options.keyPem.trim() === '') {
    throw new SigningRefused(
      `The secret ${SIGNING_KEY_ENV} is not set, so the release cannot be signed. The owner adds it to the environment tally-connector-release (apps/tally-connector/README.md, "Releases").`,
    );
  }
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(options.version)) {
    throw new SigningRefused(`${options.version} is not a version such as 0.2.0.`);
  }
  const key = privateKey(options.keyPem);
  const publicPem = createPublicKey(key).export({ type: 'spki', format: 'pem' }).toString();
  const held = options.publicKeys.some(
    (pem) => pem.replace(/\s+/g, '') === publicPem.replace(/\s+/g, ''),
  );
  if (!held) {
    throw new SigningRefused(
      `The connector does not hold the public key of ${SIGNING_KEY_ENV}, so it would refuse this release. Add the key's public half to apps/tally-connector/src/release-key.ts in a pull request first (README, "Releases").`,
    );
  }
  const sha256 = createHash('sha256').update(readFileSync(options.executable)).digest('hex');
  const signature = signRelease(key, options.version, sha256);
  if (!verifyRelease(options.publicKeys, options.version, sha256, signature)) {
    throw new SigningRefused('The signature made does not verify; nothing was written.');
  }
  return { sha256, signature };
}

if (process.argv[1]?.endsWith('sign-release.ts') === true) {
  const [executable, version] = process.argv.slice(2);
  try {
    if (executable === undefined || version === undefined) {
      throw new SigningRefused('Use: sign-release.ts <executable> <version>');
    }
    const { sha256, signature } = signExecutable({
      executable,
      version,
      keyPem: process.env[SIGNING_KEY_ENV],
      publicKeys: RELEASE_PUBLIC_KEYS,
    });
    writeFileSync(`${executable}.sha256`, `${sha256}\n`);
    writeFileSync(`${executable}.sig`, `${signature}\n`);
    process.stdout.write(`signed ${version}: sha256 ${sha256}\n`);
  } catch (error) {
    process.stderr.write(
      `${error instanceof SigningRefused ? error.message : 'The release could not be signed.'}\n`,
    );
    process.exit(1);
  }
}
