// J10's print budget (docs/03-roadmap-appendix/phase4.md §8.3, ADR 0009): renders the pack for the
// electricity company of a 10 kWp project, 25 panels with their 25 serials and every document of
// the stage listed (`src/print/fixtures/discom-pack.ts`), with headless Chromium as the render
// route does: one cold run (the browser launched for it) and three warm ones, each with its page
// count and size, against the route's 60 s (`maxDuration`). Run from `apps/web`:
// `pnpm exec tsx scripts/spike/discom-pack-print.ts`. Needs the Chromium headless shell that the
// journeys use. Writes the PDF to apps/web/.spike-output/print/discom-pack.pdf. Not part of CI.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDiscomPack } from '../../src/print/discom-pack-template';
import { fixtureDiscomPackPrint } from '../../src/print/fixtures/discom-pack';
import { createPrintRenderer, pageCount } from '../../src/print/renderer';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '..', '..'), '.spike-output', 'print');
const BUDGET_MS = 60_000;
const WARM_RUNS = 3;

async function main(): Promise<void> {
  const data = fixtureDiscomPackPrint(25);
  const rows: { run: string; ms: number; pages: number; bytes: number }[] = [];

  const coldStarted = performance.now();
  const renderer = await createPrintRenderer();
  const document = renderDiscomPack(data);
  const cold = await renderer.renderPdf(document.html, document.options);
  rows.push({
    run: 'cold (launch and render)',
    ms: Math.round(performance.now() - coldStarted),
    pages: pageCount(cold),
    bytes: cold.length,
  });
  for (let i = 1; i <= WARM_RUNS; i++) {
    const started = performance.now();
    const doc = renderDiscomPack(data);
    const pdf = await renderer.renderPdf(doc.html, doc.options);
    rows.push({
      run: `warm ${String(i)}`,
      ms: Math.round(performance.now() - started),
      pages: pageCount(pdf),
      bytes: pdf.length,
    });
  }
  await renderer.close();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'discom-pack.pdf'), cold);
  for (const row of rows) {
    process.stdout.write(
      `${row.run}: ${String(row.ms)} ms, ${String(row.pages)} pages, ${String(Math.round(row.bytes / 1024))} KB\n`,
    );
  }
  const slowest = Math.max(...rows.map((r) => r.ms));
  process.stdout.write(
    `slowest ${String(slowest)} ms of the ${String(BUDGET_MS)} ms budget: ${slowest < BUDGET_MS ? 'within' : 'over'}\n`,
  );
  if (slowest >= BUDGET_MS) process.exitCode = 1;
}

await main();
