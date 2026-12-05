import { tallyConnectorReleaseUrl } from '@shakti/contracts';
import { createHash, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { signRelease } from '../src/release-signing';

/**
 * A stand-in for GitHub's release download, for the updater's tests: the release page's address
 * answers a redirect to the download host, which serves the file. The tests' `fetch` sends both
 * hosts here, so nothing leaves the machine. Knobs cut a body short, redirect elsewhere or declare
 * no size.
 */

export interface ReleaseKeys {
  privateKey: KeyObject;
  publicPem: string;
}

/** A fresh Ed25519 pair: the tests' own release key, never the build's. */
export function releaseKeys(): ReleaseKeys {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
}

export const sha256Of = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** A release answer as the BOS gives it, signed with `keys` over the bytes' hash (or `sha256`). */
export function releaseAnswer(
  keys: ReleaseKeys,
  version: string,
  bytes: Buffer,
  overrides: { sha256?: string; url?: string } = {},
) {
  const sha256 = overrides.sha256 ?? sha256Of(bytes);
  return {
    version,
    url: overrides.url ?? tallyConnectorReleaseUrl(version),
    sha256,
    signature: signRelease(keys.privateKey, version, sha256),
    publishedAt: '2026-11-29T10:00:00.000Z',
  };
}

export class ReleaseHost {
  readonly files = new Map<string, Buffer>();
  /** Requests received, by path. */
  readonly requests: string[] = [];
  readonly knobs = {
    /** Sends this many bytes of the file and then drops the connection. */
    cutAfter: undefined as number | undefined,
    /** Redirects from the release page to this address instead of the download host. */
    redirectTo: undefined as string | undefined,
    /** Leaves out the file's size. */
    noLength: false,
  };
  private server: Server | undefined;
  private base = '';

  async start(): Promise<void> {
    this.server = createServer((request, response) => {
      const path = request.url ?? '';
      this.requests.push(path);
      const page =
        /^\/github\/techaust\/shakti_prime\/releases\/download\/tally-connector-v([^/]+)\//.exec(
          path,
        );
      if (page !== null) {
        response
          .writeHead(302, {
            location:
              this.knobs.redirectTo ??
              `https://objects.githubusercontent.com/assets/${page[1] ?? ''}`,
          })
          .end();
        return;
      }
      const asset = /^\/assets\/assets\/(.+)$/.exec(path);
      const file = asset === null ? undefined : this.files.get(asset[1] ?? '');
      if (file === undefined) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        ...(this.knobs.noLength ? {} : { 'content-length': String(file.length) }),
      });
      const cut = this.knobs.cutAfter;
      if (cut === undefined) {
        response.end(file);
        return;
      }
      response.write(file.subarray(0, cut), () => {
        response.socket?.destroy();
      });
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    this.base = `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`;
  }

  /** A `fetch` that sends GitHub's release page and its asset hosts here and refuses any other. */
  readonly fetch: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    let local: string;
    if (url.protocol === 'https:' && url.hostname === 'github.com') {
      local = `${this.base}/github${url.pathname}`;
    } else if (
      url.protocol === 'https:' &&
      (url.hostname === 'objects.githubusercontent.com' ||
        url.hostname === 'release-assets.githubusercontent.com')
    ) {
      local = `${this.base}/assets${url.pathname}`;
    } else {
      this.requests.push(`refused ${url.href}`);
      return Promise.reject(new TypeError('fetch failed'));
    }
    return fetch(local, init);
  };

  async close(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => {
      if (this.server === undefined) resolve();
      else
        this.server.close(() => {
          resolve();
        });
    });
  }
}
