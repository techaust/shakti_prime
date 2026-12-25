// Looks at the server Amplify's adapter has just packed (`.amplify/compute/default`), before it is
// kept for a deploy: what it weighs against Amplify's limit, and whether each file is in it that no
// import names, so that no build goes out that cannot print a document or cover an identity number.
// `release.yml` and `release-build.yml` run it in apps/web, right after the adapter's build:
//   pnpm exec tsx scripts/packed-build.ts
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MB = 1024 * 1024;
/** Amplify's limit for one server, which the adapter holds the build to as well. */
export const LIMIT_MB = 250;

/** The app inside the packed server: the repository's own folders are kept above it. */
export const PACKED_APP = '.amplify/compute/default/apps/web';

/** The English OCR model the masking step reads, at the checksum CI pins (`ci.yml`). */
const OCR_MODEL_SHA256 = '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91';

const tesseractCores = ['', '-simd', '-relaxedsimd'].flatMap((processor) =>
  ['', '-lstm'].map((mode) => `node_modules/tesseract.js-core/tesseract-core${processor}${mode}`),
);

/**
 * What the server reads from its own disk and no import names, by what is lost without it. Most
 * come in through `outputFileTracingIncludes` (next.config.ts), where a pattern that finds no file
 * is passed over without a word: after a renamed folder, or another way of installing.
 */
export const NEEDED: Readonly<Record<string, readonly string[]>> = {
  'Chromium, which prints every PDF': [
    // Its driver reads this list as it loads, by a path it puts together itself.
    'node_modules/playwright-core/browsers.json',
    'node_modules/@sparticuz/chromium/bin/chromium.br',
    'node_modules/@sparticuz/chromium/bin/al2023.tar.br',
    'node_modules/@sparticuz/chromium/bin/swiftshader.tar.br',
  ],
  'the fonts of Chromium and of the documents': [
    'node_modules/@sparticuz/chromium/bin/fonts.tar.br',
    ...readdirSync(new URL('../src/print/fonts/', import.meta.url))
      .filter((name) => name.endsWith('.woff2'))
      .map((name) => `src/print/fonts/${name}`),
  ],
  'the reader of PDFs': ['node_modules/@hyzyla/pdfium/dist/pdfium.wasm'],
  'the reader of pictures, which covers identity numbers': [
    'node_modules/tesseract.js/src/worker-script/node/index.js',
    'node_modules/bmp-js/index.js',
    'node_modules/wasm-feature-detect/dist/cjs/index.cjs',
    ...tesseractCores.flatMap((core) => [`${core}.js`, `${core}.wasm`]),
  ],
  'its language file': ['ocr-model/eng.traineddata.gz'],
};

interface Packed {
  path: string;
  size: number;
  /** Neither a file nor a folder: Amplify's own packing leaves it out. */
  link: boolean;
}

function filesUnder(folder: string, below = ''): Packed[] {
  return readdirSync(join(folder, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`;
    if (entry.isDirectory()) return filesUnder(folder, path);
    const link = !entry.isFile();
    return [{ path, link, size: link ? 0 : statSync(join(folder, path)).size }];
  });
}

/** The part of the server a file is counted under: its package, or the folder that holds it. */
function partOf(path: string): string {
  const parts = path.split('/');
  const at = parts.indexOf('node_modules');
  if (at !== -1) return parts.slice(0, at + (parts[at + 1]?.startsWith('@') ? 3 : 2)).join('/');
  return parts.slice(0, Math.min(3, parts.length - 1)).join('/') || path;
}

const mb = (bytes: number): string => (bytes / MB).toFixed(1);

/** What the packed app weighs, in words for the log, and all that keeps it from being deployed. */
export function lookAtPacked(app: string): { report: string[]; problems: string[] } {
  if (!existsSync(app)) return { report: [], problems: [`the build packed no ${PACKED_APP}`] };
  const files = filesUnder(app);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const parts = new Map<string, number>();
  for (const { path, size } of files)
    parts.set(partOf(path), (parts.get(partOf(path)) ?? 0) + size);
  const report = [
    `The server weighs ${mb(total)} MB; Amplify takes ${String(LIMIT_MB)} MB, so ${mb(LIMIT_MB * MB - total)} MB are left.`,
    'Its ten largest parts:',
    ...[...parts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([part, size]) => `${mb(size).padStart(7)} MB  ${part}`),
  ];

  const problems: string[] = [];
  if (total > LIMIT_MB * MB) problems.push(`it is over ${String(LIMIT_MB)} MB`);
  const there = new Map(files.map((file) => [file.path, file]));
  for (const [what, paths] of Object.entries(NEEDED)) {
    const missing = paths.filter((path) => (there.get(path)?.size ?? 0) === 0);
    if (missing.length > 0) problems.push(`${what}: not packed: ${missing.join(', ')}`);
  }
  const model = join(app, 'ocr-model', 'eng.traineddata.gz');
  if (
    existsSync(model) &&
    createHash('sha256').update(readFileSync(model)).digest('hex') !== OCR_MODEL_SHA256
  ) {
    problems.push('its language file is not the one that is pinned');
  }
  const links = files.filter((file) => file.link).map((file) => file.path);
  if (links.length > 0) {
    problems.push(
      `${String(links.length)} links, which Amplify leaves out: ${links.slice(0, 5).join(', ')}`,
    );
  }
  const never = files.filter((file) => /(^|\/)\.env|\.map$/.test(file.path) && file.size > 0);
  const maps = never.filter((file) => file.path.startsWith('.next/server/'));
  const settings = never.filter((file) => !file.path.endsWith('.map'));
  if (maps.length > 0) problems.push(`${String(maps.length)} source maps of the server`);
  if (settings.length > 0) {
    problems.push(`a file of settings: ${settings.map((file) => file.path).join(', ')}`);
  }
  return { report, problems };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { report, problems } = lookAtPacked(resolve(import.meta.dirname, '..', PACKED_APP));
  for (const line of report) console.log(line);
  for (const problem of problems) console.error(`refused: ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log('Everything the server reads from its own disk is packed.');
}
