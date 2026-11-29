import { createPublicKey, sign, verify, type KeyObject } from 'node:crypto';

/**
 * What a connector release's signature covers (docs/03-roadmap-appendix/phase5.md §2 question 2,
 * §9.2): its version and the SHA-256 of its executable, under a fixed label, signed with Ed25519 by
 * the release workflow (`packaging/sign-release.ts`) and verified by the connector before it installs
 * anything. The version is signed with the file, so a release cannot be offered under another
 * version's number, an older one included. This file imports nothing but Node's crypto, so the
 * packaging script runs it as it is.
 */

const LABEL = 'shakti-tally-connector-release';

/** The bytes signed: the label, the version and the lowercase hex SHA-256, one per line. */
export function releaseSigningMessage(version: string, sha256: string): Buffer {
  return Buffer.from(`${LABEL}\n${version}\n${sha256.toLowerCase()}`, 'utf8');
}

/** Signs a release with the Ed25519 private key; the signature in base64. */
export function signRelease(privateKey: KeyObject, version: string, sha256: string): string {
  return sign(null, releaseSigningMessage(version, sha256), privateKey).toString('base64');
}

/** An Ed25519 public key from its PEM, or undefined for anything else. */
export function releasePublicKey(pem: string): KeyObject | undefined {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' ? key : undefined;
  } catch {
    return undefined;
  }
}

/**
 * True when `signature` (base64) verifies over the version and SHA-256 with one of the release
 * keys. A malformed key or signature verifies nothing.
 */
export function verifyRelease(
  publicKeys: readonly string[],
  version: string,
  sha256: string,
  signature: string,
): boolean {
  if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) return false;
  const bytes = Buffer.from(signature, 'base64');
  const message = releaseSigningMessage(version, sha256);
  return publicKeys.some((pem) => {
    const key = releasePublicKey(pem);
    if (key === undefined) return false;
    try {
      return verify(null, message, key, bytes);
    } catch {
      return false;
    }
  });
}
