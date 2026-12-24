import { S3Client } from '@aws-sdk/client-s3';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { s3FileStore, STORE_LIMITS, transferLimitMs } from './s3-store';

/*
 * A store that stops answering (docs/04-architecture.md §9): the S3 client is the real one, talking
 * to a server of this test's own that answers late, half or never. Each call ends as a refusal after
 * its stated time, so no run of a worker is held by one answer that never comes.
 */

let server: Server | undefined;
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((done) => {
    if (server === undefined) done();
    else
      server.close(() => {
        done();
      });
  });
  server = undefined;
});

const KEY = '1/quote_pdf/0198a000-0000-7000-8000-000000000001.pdf';

/** The store over a server that answers as `answer` says, with short limits. */
async function storeOver(answer: (request: IncomingMessage, response: ServerResponse) => void) {
  const made = createServer(answer);
  server = made;
  await new Promise<void>((done) => made.listen(0, '127.0.0.1', done));
  const { port } = made.address() as AddressInfo;
  return s3FileStore({
    bucket: 'shakti-prime-test-files',
    kmsKeyId: 'alias/test',
    region: 'ap-south-1',
    limits: { askMs: 300, deleteMs: 300, startMs: 300, bytesPerSecond: 1_000_000 },
    client: new S3Client({
      region: 'ap-south-1',
      endpoint: `http://127.0.0.1:${String(port)}`,
      forcePathStyle: true,
      credentials: { accessKeyId: 'test-access-key', secretAccessKey: 'test secret phrase' },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  });
}

/** How long a call took before it was refused, in milliseconds. */
async function refusedAfter(call: Promise<unknown>): Promise<number> {
  const started = performance.now();
  await expect(call).rejects.toThrow(/the store did not answer/);
  return performance.now() - started;
}

describe('a store that never answers', () => {
  it('refuses each call after its own limit', async () => {
    const store = await storeOver(() => undefined);
    for (const [name, call] of Object.entries({
      delete: () => store.delete(KEY),
      head: () => store.head(KEY),
      tags: () => store.tags(KEY),
      list: () => store.list('1/quote_pdf/'),
      get: () => store.get(KEY),
      put: () => store.put(KEY, new Uint8Array(10), 'application/pdf'),
    })) {
      const ms = await refusedAfter(call());
      expect(ms, name).toBeGreaterThanOrEqual(290);
      expect(ms, name).toBeLessThan(1_500);
    }
  }, 20_000);

  it('refuses a deletion that listed the versions and never heard of their removal', async () => {
    let calls = 0;
    const store = await storeOver((request, response) => {
      calls += 1;
      if (request.method !== 'GET') return;
      response.setHeader('content-type', 'application/xml');
      response.end(
        `<?xml version="1.0"?><ListVersionsResult><IsTruncated>false</IsTruncated><Version><Key>${KEY}</Key><VersionId>v1</VersionId><LastModified>2026-01-01T00:00:00.000Z</LastModified></Version></ListVersionsResult>`,
      );
    });
    const ms = await refusedAfter(store.delete(KEY));
    expect(ms).toBeLessThan(1_500);
    expect(calls).toBe(2);
  }, 10_000);

  it('refuses a download that stops half way through its bytes', async () => {
    const store = await storeOver((_request, response) => {
      response.writeHead(200, { 'content-length': '1000', 'content-type': 'application/pdf' });
      response.write(Buffer.alloc(100));
    });
    const ms = await refusedAfter(store.get(KEY));
    expect(ms).toBeLessThan(1_500);
  }, 10_000);

  it('gives a large file the time its size needs, a small one little', async () => {
    // Three hundredths of a second for each of ten pieces: longer than a small file may take.
    const size = 1_000_000;
    const store = await storeOver((_request, response) => {
      response.writeHead(200, { 'content-length': String(size) });
      let sent = 0;
      const piece = () => {
        response.write(Buffer.alloc(size / 10));
        sent += 1;
        if (sent < 10) setTimeout(piece, 50);
        else response.end();
      };
      piece();
    });
    expect((await store.get(KEY))?.length).toBe(size);
  }, 10_000);

  it('leaves nothing under the key when an upload breaks', async () => {
    const kept = new Map<string, Buffer>();
    const store = await storeOver((request, response) => {
      // As S3 does: an object stands only once all its bytes came.
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('error', () => undefined);
      request.on('end', () => {
        if (request.method === 'PUT') kept.set(request.url ?? '', Buffer.concat(chunks));
        response.end();
      });
      if (request.method === 'PUT' && kept.size === 0 && broken) request.pause();
    });
    let broken = true;
    await refusedAfter(store.put(KEY, new Uint8Array(4_000_000), 'application/pdf'));
    expect(kept.size).toBe(0);
    broken = false;
    await store.put(KEY, new Uint8Array(4_000_000), 'application/pdf');
    expect([...kept.values()].map((b) => b.length)).toEqual([4_000_000]);
  }, 20_000);
});

describe('the limits themselves', () => {
  it('end a deletion, and any question, before a row held for it stops the next one waiting', () => {
    // `lock_timeout` is 10 seconds and an idle transaction ends at 30 (packages/db/src/migrate.ts).
    expect(STORE_LIMITS.deleteMs).toBeLessThan(10_000);
    expect(STORE_LIMITS.askMs).toBeLessThan(10_000);
  });

  it('let the largest file through, and end inside a worker’s minute', () => {
    const largest = 25 * 1024 * 1024;
    expect(transferLimitMs(largest)).toBeGreaterThan(30_000);
    expect(transferLimitMs(largest)).toBeLessThanOrEqual(45_000);
    expect(transferLimitMs(1_000)).toBeLessThan(12_000);
  });
});
