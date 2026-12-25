import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { API_CONTENT_SECURITY_POLICY } from './src/csp';
import { withoutServerMaps } from './src/server-maps';

/**
 * The message catalogue is compiled in the build: every `messages/en.json` import gets each sentence
 * with its values already found, so the browser is sent a small formatter instead of the parser of
 * sentence patterns (9 kB off every page). next-intl still marks `precompile` experimental;
 * `src/i18n/precompile.test.ts` formats every message both ways and fails when an update changes or
 * drops it. To turn it off, take `experimental` out: nothing else depends on it, and the pages gain
 * the parser back. While it is on, a sentence with a value in it is not a string, so code formats
 * it with a translator, never with `replace` (the same test checks). The small formatter is
 * stricter than the parser about the values it is given; `readEveryValue` below makes up for it.
 */
const withNextIntl = createNextIntlPlugin({
  requestConfig: './src/i18n/request.ts',
  experimental: {
    messages: { path: './messages', format: 'json', locales: ['en'], precompile: true },
  },
});

/**
 * Puts `src/i18n/format-message.ts` where next-intl set its small formatter, so a count given as text
 * and an empty value read as they do with parsed messages. Without `precompile` there is no small
 * formatter, and nothing changes.
 */
function readEveryValue(next: NextConfig): NextConfig {
  const aliases = next.turbopack?.resolveAlias;
  const small = aliases?.['use-intl/format-message'];
  if (small === undefined) return next;
  return {
    ...next,
    turbopack: {
      ...next.turbopack,
      resolveAlias: {
        ...aliases,
        'next-intl-compiled-format': small,
        'use-intl/format-message': './src/i18n/format-message.ts',
      },
    },
  };
}

/**
 * Response headers for every route (docs/07-security.md §2). A page's Content-Security-Policy carries
 * a per-request nonce and is set by `src/proxy.ts`; the JSON routes, which load nothing, get a
 * fixed one here.
 */
const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

/**
 * The commit the release builds from (`BOS_COMMIT_SHA`, docs/03-roadmap-appendix/new-deployment.md
 * §3.2), written into the build wherever the code reads `process.env.BOS_COMMIT_SHA`
 * (`src/build-commit.ts`), so the running app knows it with no run-time variable. A build made
 * without it (locally, in CI) inlines nothing.
 */
const BUILD_COMMIT = process.env.BOS_COMMIT_SHA;

/**
 * Where tesseract.js stands with the packages it loads beside it: in a folder of pnpm's store, or, in
 * the release's own flat install (`release.yml`), at the top. A pattern that finds no file is passed
 * over without a word, so `scripts/packed-build.ts` looks for the files themselves in what a release
 * has packed.
 */
const TESSERACT = '../../node_modules{/.pnpm/tesseract.js@*/node_modules,}';

const config: NextConfig = {
  typedRoutes: true,
  env: BUILD_COMMIT === undefined || BUILD_COMMIT === '' ? {} : { BOS_COMMIT_SHA: BUILD_COMMIT },
  transpilePackages: [
    '@shakti/contracts',
    '@shakti/db',
    '@shakti/domain',
    '@shakti/tokens',
    '@shakti/ui',
    '@shakti/voice',
  ],
  // Chromium's driver and the serverless Chromium build load files beside their own code at run
  // time, so they stay plain packages rather than bundled (ADR 0009); so does PDFium, which loads its
  // WebAssembly beside its code. The OCR masking step (tesseract.js) starts its worker from a
  // script beside its own code too; bundled, that path pointed nowhere and every masked upload of
  // a production build stopped there (J3's document journey).
  serverExternalPackages: [
    'postgres',
    '@node-rs/argon2',
    'playwright-core',
    '@sparticuz/chromium',
    '@hyzyla/pdfium',
    'tesseract.js',
  ],
  // The serverless Chromium (`bin/*.br`, unpacked on a cold start) goes only with the render route,
  // the one function that prints on a hosted runtime (docs/runbooks/deploy.md).
  // The package finds `bin` beside its own real path in pnpm's store, so that path is the one
  // traced: the link under the app's node_modules would not be followed if the function's files
  // were copied as plain files.
  // The packages the masking worker loads are named through the folder beside tesseract.js, which is
  // where its own `require()` looks for them (e2e/ocr-trace.spec.ts runs them from the trace).
  outputFileTracingIncludes: {
    '/api/v1/workers/pdf/render': [
      '../../node_modules{/.pnpm/@sparticuz+chromium@*/node_modules,}/@sparticuz/chromium/bin/**',
      // Its driver reads this list as it loads, by a path it puts together itself, so no trace finds
      // it; without it no PDF is printed.
      '../../node_modules{/.pnpm/playwright-core@*/node_modules,}/playwright-core/browsers.json',
      './src/print/fonts/**',
    ],
    // The file checks mask a customer's document in the one route the queue delivers events to. The
    // OCR step starts a worker thread from a script no import reaches, and that script loads one of
    // the WebAssembly builds by what the processor supports.
    '/api/v1/workers/outbox/\\[type\\]': [
      `${TESSERACT}/tesseract.js/src/**`,
      `${TESSERACT}/bmp-js/{index.js,package.json,lib/**}`,
      `${TESSERACT}/wasm-feature-detect/{package.json,dist/**}`,
      `${TESSERACT}/tesseract.js-core/package.json`,
      `${TESSERACT}/tesseract.js-core/tesseract-core{,-simd,-relaxedsimd}{,-lstm}.{js,wasm}`,
      // The English model, which a release puts there (tools/release/ocr-model.sh) and
      // `OCR_LANG_PATH` names; no other build has the folder.
      './ocr-model/eng.traineddata.gz',
    ],
    // HP1: the help panel reads the help of the screen it opens on, from any staff screen, and asks
    // for the role's guide by a hash of its words, its template and the fonts it embeds.
    '/**': ['./help/*.md', './help/guides/*.md', './src/print/fonts/*.woff2'],
  },
  // The database package names the repository's `.env` by its path for local scripts
  // (packages/db/src/env.ts), so a build made beside one would pack it with nearly every route. A
  // hosted runtime has its settings as variables (e2e/ocr-trace.spec.ts reads the traces).
  outputFileTracingExcludes: { '**': ['../../.env*', './.env*'] },
  // No body limit is raised: every file, an import file included, goes straight to the file store
  // on a pre-signed address (docs/06-api.md §3.2), so server actions keep Next.js's default.
  poweredByHeader: false,
  headers() {
    return Promise.resolve([
      { source: '/(.*)', headers: SECURITY_HEADERS },
      {
        source: '/api/(.*)',
        headers: [{ key: 'Content-Security-Policy', value: API_CONTENT_SECURITY_POLICY }],
      },
      // The push service worker: always checked for a newer copy, and allowed to load only from
      // this site (it shows alerts and opens this site's screens).
      {
        source: '/push-sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; frame-ancestors 'none'" },
        ],
      },
      // The reset token travels in the query string: never leak it through a referrer.
      { source: '/set-password', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ]);
  },
};

/**
 * Source maps go to Sentry at build time only when `SENTRY_AUTH_TOKEN` is set (a hosted build),
 * named by the commit like the events, and are deleted from the output after the upload. Without
 * the token the build is not wrapped at all, so a local or CI build carries nothing of Sentry's
 * and needs none of its variables. Sentry itself starts at run time only with a DSN
 * (`src/instrumentation.ts`, `src/observability`).
 */
function withSentry(next: NextConfig): NextConfig {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  if (authToken === undefined || authToken.trim() === '') return next;
  const commit = process.env.BOS_COMMIT_SHA;
  const org = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  return withSentryConfig(next, {
    ...(org === undefined || org === '' ? {} : { org }),
    ...(project === undefined || project === '' ? {} : { project }),
    authToken,
    silent: true,
    telemetry: false,
    ...(commit === undefined || commit === '' ? {} : { release: { name: commit } }),
    sourcemaps: { delete: true },
  });
}

export default withoutServerMaps(withSentry(readEveryValue(withNextIntl(config))));
