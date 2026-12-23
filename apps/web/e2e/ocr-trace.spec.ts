import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { expect, projectName, test } from './support/fixtures';

// The file checks cover the identity numbers of a customer's document with tesseract.js, whose
// worker script and WebAssembly no import names: a hosted function carries only the files its trace
// lists, so one left out of `outputFileTracingIncludes` (next.config.ts) would stop every masked
// upload there while every local run passed. This reads the trace the build under test wrote for
// the route that masks, copies its packages alone to a folder outside the repository, and starts
// the OCR worker from there. No page is opened; the journeys are where CI has the build.

const REPO = resolve(import.meta.dirname, '..', '..', '..');
/** The route the queue delivers every event to, `files.file.uploaded` with them. */
const TRACE = resolve(
  import.meta.dirname,
  '../.next/server/app/api/v1/workers/outbox/[type]/route.js.nft.json',
);
/** Every WebAssembly build the worker may choose, by the processor and the reading mode. */
const CORES = ['', '-simd', '-relaxedsimd'].flatMap((processor) =>
  ['', '-lstm'].map((mode) => `tesseract-core${processor}${mode}`),
);

/** Everything the build under test wrote for the server. */
const SERVER = resolve(import.meta.dirname, '../.next/server');

/** The files a trace lists, by their paths in the repository. */
function tracedFiles(trace: string): string[] {
  const { files } = JSON.parse(readFileSync(trace, 'utf8')) as { files: string[] };
  return files.map((file) => relative(REPO, resolve(dirname(trace), file)));
}

/** The traced files of the installed packages, by their paths in the repository. */
function tracedPackages(): string[] {
  return tracedFiles(TRACE).filter((file) => file.startsWith('node_modules'));
}

/** Copies the files, links as links, to the same paths under `to`. */
function copyTraced(files: readonly string[], to: string): void {
  for (const file of files) {
    const source = join(REPO, file);
    const target = join(to, file);
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    if (lstatSync(source).isSymbolicLink()) symlinkSync(readlinkSync(source), target);
    else copyFileSync(source, target);
  }
}

/** Starts the OCR worker's script and has it load its engine, as `createWorker` does first. */
function loadEngine(script: string): Promise<string> {
  return new Promise((done) => {
    const worker = new Worker(script, { stdout: true, stderr: true });
    const finish = (outcome: string) => {
      clearTimeout(timer);
      done(outcome);
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      finish('no answer');
    }, 20_000);
    worker.on('error', (error) => {
      finish(`failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    worker.on('message', (message: { status: string; data?: unknown }) => {
      if (message.status === 'resolve') finish('loaded');
      if (message.status === 'reject') finish(`refused: ${String(message.data)}`);
    });
    worker.postMessage({
      workerId: 'trace',
      jobId: 'load',
      action: 'load',
      payload: { options: { lstmOnly: true } },
    });
  });
}

test.describe('the files the masking route is packed with', () => {
  test.beforeEach(() => {
    test.skip(projectName() !== 'desktop-light', 'one build, one trace: read once');
    // The hosted app runs on Linux, as CI does; Windows links are absolute, into the repository.
    test.skip(process.platform === 'win32', 'the traced links are Linux ones');
  });

  test('start the OCR worker with nothing else of the repository, and not with one left out', async () => {
    const files = tracedPackages();
    const one = (end: string) => {
      const found = files.filter((file) => file.endsWith(end));
      expect(found, end).toHaveLength(1);
      return found[0] ?? '';
    };
    // The processor picks the build, so each must be there, not only the one this machine loads.
    for (const core of CORES) {
      one(`/tesseract.js-core/${core}.js`);
      one(`/tesseract.js-core/${core}.wasm`);
    }
    const script = one('/tesseract.js/src/worker-script/node/index.js');

    const folder = mkdtempSync(join(tmpdir(), 'shakti-ocr-trace-'));
    try {
      copyTraced(files, folder);
      expect(await loadEngine(join(folder, script))).toBe('loaded');

      // The check itself: with any part of the worker missing, the same start fails.
      for (const part of [
        '/tesseract.js/src/worker-script/index.js',
        '/tesseract.js/src/worker-script/node/getCore.js',
        '/bmp-js/index.js',
        '/wasm-feature-detect/dist/cjs/index.cjs',
      ]) {
        const file = join(folder, one(part));
        renameSync(file, `${file}.left-out`);
        expect(await loadEngine(join(folder, script)), part).toContain('failed');
        renameSync(`${file}.left-out`, file);
      }
      const cores = join(folder, dirname(one('/tesseract.js-core/tesseract-core.wasm')));
      for (const core of CORES) rmSync(join(cores, `${core}.wasm`));
      expect(await loadEngine(join(folder, script)), 'the WebAssembly').not.toBe('loaded');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

test.describe('the files every route is packed with', () => {
  test.beforeEach(() => {
    test.skip(projectName() !== 'desktop-light', 'one build, one trace: read once');
  });

  // The database package names the repository's `.env` by its path, for local scripts, so a build made
  // beside one would pack its secrets with nearly every route. CI builds with none, where this holds
  // of itself; a build on a developer's machine has one, and there it is the check.
  test('hold no .env file, and still hold the fonts, the guides and Chromium', () => {
    const traces = readdirSync(SERVER, { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.nft.json'),
    );
    expect(traces.length).toBeGreaterThan(100);
    const secrets = traces.filter((trace) =>
      tracedFiles(join(SERVER, trace)).some((file) => /(^|[\\/])\.env(\.|$)/.test(file)),
    );
    expect(secrets).toEqual([]);

    const page = tracedFiles(join(SERVER, 'app/(bos)/imports/page.js.nft.json'));
    for (const kept of [
      /^apps\/web\/help\/guides\/.+\.md$/,
      /^apps\/web\/src\/print\/fonts\/.+\.woff2$/,
    ]) {
      expect(page.filter((file) => kept.test(file)).length, String(kept)).toBeGreaterThan(0);
    }
    const render = tracedFiles(join(SERVER, 'app/api/v1/workers/pdf/render/route.js.nft.json'));
    expect(render.filter((file) => /\/chromium\/bin\/.+\.br$/.test(file)).length).toBeGreaterThan(
      0,
    );
  });
});
