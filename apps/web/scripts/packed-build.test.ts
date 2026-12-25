import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMIT_MB, lookAtPacked, NEEDED } from './packed-build';

let app = '';
/** Puts a file of a size where the adapter would, without writing its bytes. */
const pack = (path: string, bytes = 1) => {
  const file = join(app, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  truncateSync(file, bytes);
};
const MODEL = 'ocr-model/eng.traineddata.gz';
/** Everything but the OCR model, whose bytes are held to their checksum. */
const others = Object.values(NEEDED)
  .flat()
  .filter((path) => path !== MODEL);

beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), 'packed-'));
  for (const path of others) pack(path);
});
afterEach(() => {
  rmSync(app, { recursive: true, force: true });
});

describe('the packed server', () => {
  it('names what is lost with each file that is missing or empty', () => {
    expect(lookAtPacked(app).problems).toEqual([`its language file: not packed: ${MODEL}`]);
    for (const [what, paths] of Object.entries(NEEDED)) {
      for (const path of paths) {
        if (path === MODEL) continue;
        pack(path, 0);
        expect(lookAtPacked(app).problems).toContain(`${what}: not packed: ${path}`);
        pack(path);
      }
    }
  });

  it('looks for Chromium, its fonts, the documents’ fonts, the PDF reader and the OCR', () => {
    for (const named of [
      'node_modules/@sparticuz/chromium/bin/chromium.br',
      'node_modules/@sparticuz/chromium/bin/fonts.tar.br',
      'src/print/fonts/Inter-Regular.woff2',
      'node_modules/@hyzyla/pdfium/dist/pdfium.wasm',
      'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm',
    ]) {
      expect(others).toContain(named);
    }
  });

  it('refuses a language file that is not the one CI’s masking tests read', () => {
    pack(MODEL, 100);
    expect(lookAtPacked(app).problems).toEqual(['its language file is not the one that is pinned']);
  });

  it('says what it weighs, its largest parts and what is left, and refuses past the limit', () => {
    pack('.next/server/chunks/a.js', 30 * 1024 * 1024);
    pack('node_modules/@sparticuz/chromium/bin/chromium.br', 70 * 1024 * 1024);
    const { report, problems } = lookAtPacked(app);
    expect(report[0]).toBe(
      'The server weighs 100.0 MB; Amplify takes 250 MB, so 150.0 MB are left.',
    );
    expect(report.slice(2, 4)).toEqual([
      '   70.0 MB  node_modules/@sparticuz/chromium',
      '   30.0 MB  .next/server/chunks',
    ]);
    expect(report.length).toBeLessThanOrEqual(12);
    expect(problems.join()).not.toContain('over');
    pack('.next/server/chunks/b.js', LIMIT_MB * 1024 * 1024);
    expect(lookAtPacked(app).problems).toContain('it is over 250 MB');
  });

  it('refuses a link, a map of the server and a file of settings', () => {
    symlinkSync('../nowhere', join(app, 'node_modules', 'postgres'));
    pack('.next/server/chunks/a.js.map');
    pack('.env.production');
    const { problems } = lookAtPacked(app);
    expect(problems).toContain('1 links, which Amplify leaves out: node_modules/postgres');
    expect(problems).toContain('1 source maps of the server');
    expect(problems).toContain('a file of settings: .env.production');
  });

  it('refuses a build that packed nothing', () => {
    expect(lookAtPacked(join(app, 'none')).problems).toHaveLength(1);
  });
});
