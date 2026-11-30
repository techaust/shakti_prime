import { tallyConnectorReleaseUrl } from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { closeSync, openSync, rmSync, writeSync } from 'node:fs';

/**
 * Downloads a release to a temporary file (docs/03-roadmap-appendix/phase5.md §9.2), bounded on
 * every side: only from the release's own address on the repository's GitHub release page, through
 * at most three redirects and only to GitHub's release-asset hosts; within `maxBytes`, refused as
 * soon as the size says more or the bytes pass it; within `timeoutMs` for the whole file. The
 * SHA-256 is taken as the bytes arrive. Whatever fails, the temporary file is removed.
 */

export type DownloadProblem = 'bad_url' | 'download_failed' | 'too_large';

export class DownloadFailed extends Error {
  override name = 'DownloadFailed';
  constructor(readonly reason: DownloadProblem) {
    super(reason);
  }
}

/**
 * Where GitHub serves a release's file once its page redirects: the two hosts it has used for
 * release assets, and none of its other `githubusercontent.com` hosts, which serve anyone's files.
 */
export const RELEASE_ASSET_HOSTS: readonly string[] = [
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
];
const MAX_REDIRECTS = 3;

export function isGitHubDownloadHost(url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    url.port === '' &&
    RELEASE_ASSET_HOSTS.includes(url.hostname)
  );
}

export interface DownloadOptions {
  version: string;
  /** The address the BOS named; it must be the release's own (`tallyConnectorReleaseUrl()`). */
  url: string;
  /** The temporary file written. */
  to: string;
  maxBytes: number;
  timeoutMs: number;
  fetch?: typeof fetch;
}

/** The file's SHA-256 in lowercase hex and its size, once it is whole on disk. */
export async function downloadRelease(
  options: DownloadOptions,
): Promise<{ sha256: string; bytes: number }> {
  if (options.url !== tallyConnectorReleaseUrl(options.version))
    throw new DownloadFailed('bad_url');
  const get = options.fetch ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs);
  let url = new URL(options.url);
  let response: Response | undefined;
  try {
    for (let hop = 0; ; hop += 1) {
      response = await get(url, { redirect: 'manual', signal });
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (location === null || hop >= MAX_REDIRECTS) throw new DownloadFailed('download_failed');
      const next = new URL(location, url);
      if (!isGitHubDownloadHost(next)) throw new DownloadFailed('bad_url');
      url = next;
    }
  } catch (error) {
    if (error instanceof DownloadFailed) throw error;
    throw new DownloadFailed('download_failed');
  }
  if (!response.ok || response.body === null) {
    await response.body?.cancel();
    throw new DownloadFailed('download_failed');
  }
  const declared = Number(response.headers.get('content-length') ?? Number.NaN);
  if (Number.isFinite(declared) && declared > options.maxBytes) {
    await response.body.cancel();
    throw new DownloadFailed('too_large');
  }

  const hash = createHash('sha256');
  let bytes = 0;
  let file: number;
  try {
    file = openSync(options.to, 'w', 0o600);
  } catch (error) {
    // The temporary file cannot be written (a full disk, a folder gone): the body is not read.
    await response.body.cancel();
    throw error;
  }
  let whole = false;
  try {
    // Node's types give a fetch body's chunks as `any`; they are bytes.
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const next = () =>
      reader.read().catch(() => {
        throw new DownloadFailed('download_failed');
      });
    for (let chunk = await next(); !chunk.done; chunk = await next()) {
      bytes += chunk.value.byteLength;
      if (bytes > options.maxBytes) {
        await reader.cancel();
        throw new DownloadFailed('too_large');
      }
      hash.update(chunk.value);
      writeSync(file, chunk.value);
    }
    // A body cut short of the size the server declared is not the file.
    if (Number.isFinite(declared) && bytes !== declared)
      throw new DownloadFailed('download_failed');
    whole = true;
  } finally {
    closeSync(file);
    if (!whole) rmSync(options.to, { force: true });
  }
  return { sha256: hash.digest('hex'), bytes };
}
