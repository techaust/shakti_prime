import { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';
import {
  contentSecurityPolicy,
  fileUploadOrigins,
  mapTileOrigins,
  sentryIngestOrigin,
} from './csp';
import { s3FileStore } from './files/s3-store';

describe('Content-Security-Policy (AUDIT L43)', () => {
  it('runs only scripts that carry this request nonce, and never inline ones without it', () => {
    const csp = contentSecurityPolicy('bm9uY2U=', false);
    const scripts = csp.split('; ').find((d) => d.startsWith('script-src')) ?? '';
    expect(scripts).toContain("'nonce-bm9uY2U='");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
    // The push service worker loads from this site only (docs/03-roadmap-appendix/phase1.md §8.1).
    expect(csp).toContain("worker-src 'self'");
  });

  it("allows eval only in development, where React's error stacks need it", () => {
    expect(contentSecurityPolicy('n', true)).toContain("'unsafe-eval'");
  });

  it('lets the browser reach Sentry only when a DSN names its ingest host', () => {
    const connect = (csp: string) => csp.split('; ').find((d) => d.startsWith('connect-src'));
    expect(connect(contentSecurityPolicy('n', false))).toBe(
      "connect-src 'self' https://challenges.cloudflare.com",
    );
    const origin = sentryIngestOrigin('https://publickey@o4501.ingest.us.sentry.io/4502');
    expect(origin).toBe('https://o4501.ingest.us.sentry.io');
    expect(connect(contentSecurityPolicy('n', false, origin))).toBe(
      "connect-src 'self' https://challenges.cloudflare.com https://o4501.ingest.us.sentry.io",
    );
  });

  it('opens nothing for a missing, empty or plain-http DSN', () => {
    for (const dsn of [undefined, '', '  ', 'http://key@sentry.local/1', 'not a dsn']) {
      expect(sentryIngestOrigin(dsn)).toBeUndefined();
    }
  });
});

describe('the file bucket in the page policy', () => {
  it('lets a page upload to the environment’s bucket only when S3 is configured', () => {
    expect(fileUploadOrigins({})).toEqual([]);
    expect(fileUploadOrigins({ FILES_BUCKET: 'shakti-prime-dev-files' })).toEqual([]);
    const origins = fileUploadOrigins({
      FILES_BUCKET: 'shakti-prime-dev-files',
      FILES_KMS_KEY_ID: 'alias/shakti-prime-dev-files',
    });
    expect(origins).toEqual(['https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com']);
    expect(contentSecurityPolicy('n', false, undefined, origins)).toContain(
      "connect-src 'self' https://challenges.cloudflare.com https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com",
    );
    // A vault or call recording plays from the bucket's signed address (K3, T3); nowhere else.
    expect(contentSecurityPolicy('n', false, undefined, origins)).toContain(
      "media-src 'self' https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com;",
    );
    expect(contentSecurityPolicy('n', false)).toContain("media-src 'self';");
  });

  it('never writes a name that could widen the policy', () => {
    expect(
      fileUploadOrigins({ FILES_BUCKET: "x; script-src 'unsafe-inline'", FILES_KMS_KEY_ID: 'k' }),
    ).toEqual([]);
    expect(
      fileUploadOrigins({ FILES_BUCKET: 'ok-bucket', FILES_KMS_KEY_ID: 'k', AWS_REGION: 'x y' }),
    ).toEqual([]);
  });
});

describe('the scheduling board map in the page policy (J5)', () => {
  it('lets the browser fetch tiles only from the https origin the tile address names', () => {
    expect(mapTileOrigins({})).toEqual([]);
    expect(mapTileOrigins({ SCHEDULE_MAP_TILE_URL: '' })).toEqual([]);
    expect(mapTileOrigins({ SCHEDULE_MAP_TILE_URL: 'http://tiles.local/{z}/{x}/{y}.png' })).toEqual(
      [],
    );
    expect(
      mapTileOrigins({ SCHEDULE_MAP_TILE_URL: 'https://tiles.local/{z}/{x}/{y}.png?key=abc' }),
    ).toEqual(['https://tiles.local']);
    const csp = contentSecurityPolicy('n', false, undefined, [], ['https://tiles.local']);
    expect(csp).toContain(
      "connect-src 'self' https://challenges.cloudflare.com https://tiles.local",
    );
    expect(csp).toContain("worker-src 'self'");
  });
});

/** One whole line of the policy, named by its directive. */
const line = (csp: string, directive: string) =>
  csp.split('; ').find((d) => d.startsWith(`${directive} `));

describe('the pictures a page may draw', () => {
  const BUCKET = 'shakti-prime-dev-files';
  const KEY = 'alias/shakti-prime-dev-files';
  const FILES = 'https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com';
  const NO_STORE = "img-src 'self' data:";

  it('come from the app itself alone when no file bucket is configured', () => {
    expect(line(contentSecurityPolicy('n', false), 'img-src')).toBe(NO_STORE);
    expect(line(contentSecurityPolicy('n', true), 'img-src')).toBe(NO_STORE);
  });

  it('leave the whole policy as it stands, to the letter, when no file bucket is configured', () => {
    expect(contentSecurityPolicy('n', false)).toBe(
      "default-src 'self'; script-src 'self' 'nonce-n' 'strict-dynamic' https://challenges.cloudflare.com; " +
        "style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; font-src 'self'; " +
        "worker-src 'self'; connect-src 'self' https://challenges.cloudflare.com; " +
        "frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'self'; " +
        "form-action 'self'; object-src 'none'; upgrade-insecure-requests",
    );
  });

  it('come from the environment’s own bucket too, and from nowhere else', () => {
    const origins = fileUploadOrigins({ FILES_BUCKET: BUCKET, FILES_KMS_KEY_ID: KEY });
    expect(line(contentSecurityPolicy('n', false, undefined, origins), 'img-src')).toBe(
      `${NO_STORE} ${FILES}`,
    );
  });

  it.each([
    ['the bucket alone', { FILES_BUCKET: BUCKET }],
    ['the key alone', { FILES_KMS_KEY_ID: KEY }],
    [
      'a bucket name that carries a directive',
      { FILES_BUCKET: "x https:; img-src *; script-src 'unsafe-inline'", FILES_KMS_KEY_ID: KEY },
    ],
    ['a wildcard for a bucket', { FILES_BUCKET: '*', FILES_KMS_KEY_ID: KEY }],
    ['a region that is none', { FILES_BUCKET: BUCKET, FILES_KMS_KEY_ID: KEY, AWS_REGION: '* x' }],
  ])('gain nothing from %s', (_what, env) => {
    const csp = contentSecurityPolicy('n', false, undefined, fileUploadOrigins(env));
    expect(csp).toBe(contentSecurityPolicy('n', false));
    expect(line(csp, 'img-src')).toBe(NO_STORE);
  });

  it('never come from the error reports’, the live socket’s or the map tiles’ address', () => {
    const csp = contentSecurityPolicy(
      'n',
      false,
      'https://o4501.ingest.us.sentry.io',
      [FILES],
      ['wss://socket.local', ...mapTileOrigins({ SCHEDULE_MAP_TILE_URL: 'https://t.local/{z}' })],
    );
    expect(line(csp, 'img-src')).toBe(`${NO_STORE} ${FILES}`);
    expect(line(csp, 'connect-src')).toBe(
      `connect-src 'self' https://challenges.cloudflare.com https://o4501.ingest.us.sentry.io ${FILES} wss://socket.local https://t.local`,
    );
  });

  it('change no other line of the policy', () => {
    const lines = (origins: string[]) =>
      contentSecurityPolicy('n', false, undefined, origins).split('; ');
    const without = lines([]);
    const changed = lines([FILES]).filter((d, at) => d !== without[at]);
    expect(changed).toEqual([
      `${NO_STORE} ${FILES}`,
      `media-src 'self' ${FILES}`,
      `connect-src 'self' https://challenges.cloudflare.com ${FILES}`,
    ]);
    expect(line(contentSecurityPolicy('n', false, undefined, [FILES]), 'frame-src')).toBe(
      'frame-src https://challenges.cloudflare.com',
    );
    expect(line(contentSecurityPolicy('n', false, undefined, [FILES]), 'object-src')).toBe(
      "object-src 'none'",
    );
  });

  it('are exactly those the file store signs an address for', async () => {
    const env = { FILES_BUCKET: BUCKET, FILES_KMS_KEY_ID: KEY, AWS_REGION: 'ap-south-1' };
    const store = s3FileStore({
      bucket: env.FILES_BUCKET,
      kmsKeyId: env.FILES_KMS_KEY_ID,
      region: env.AWS_REGION,
      // Credentials that sign nothing real: only the address's host is read.
      client: new S3Client({
        region: env.AWS_REGION,
        credentials: { accessKeyId: 'test-access-key', secretAccessKey: 'test secret phrase' },
      }),
    });
    const get = await store.presignGet('1/survey_photo/019.jpg', {
      filename: 'Roof.jpg',
      disposition: 'inline',
    });
    const csp = contentSecurityPolicy('n', false, undefined, fileUploadOrigins(env));
    expect(line(csp, 'img-src')?.split(' ')).toContain(new URL(get.url).origin);
  });
});
