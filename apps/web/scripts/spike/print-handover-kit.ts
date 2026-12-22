// Handover kit print budget (J11, docs/03-roadmap-appendix/phase4.md §9.1), run by hand with
// `pnpm --filter web exec tsx scripts/spike/print-handover-kit.ts`, never in CI.
// Renders a PM Surya Ghar kit with 25 warranty cards and both certificates as the render worker
// does (a PDF certificate's pages drawn as JPEG pictures with `renderPdfPages`, a photo inlined),
// for three certificate weights, and measures the time of drawing the pages plus the render, the
// page count and the bytes, against the render route's 60 s and the kit's 15 MB upload limit.
// Writes docs/04-architecture-appendix/results/print-handover-kit.json and the PDFs to
// apps/web/.spike-output/print-handover-kit/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { PrintImage } from '../../src/print/company';
import {
  spikeCompany,
  spikeHandoverKit,
  spikeQuote,
} from '../../src/print/fixtures/spike-documents';
import type { HandoverKitPrint } from '../../src/print/handover-kit-template';
import { renderHandoverKit } from '../../src/print/handover-kit-template';
import { renderQuote } from '../../src/print/quote-template';
import { createPrintRenderer, pageCount, type PrintRenderer } from '../../src/print/renderer';
import { renderPdfPages } from '../../src/workers/files/pdf-pages';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..', '..');
const repoRoot = resolve(webRoot, '..', '..');
const outDir = join(webRoot, '.spike-output', 'print-handover-kit');
const resultFile = join(
  repoRoot,
  'docs',
  '04-architecture-appendix',
  'results',
  'print-handover-kit.json',
);

const WARM_RUNS = 3;
const SERIALS = 25;
const ROUTE_LIMIT_MS = 60_000;
const KIT_LIMIT_BYTES = 15 * 1024 * 1024;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0);
}

/** A phone photo of a paper certificate: 4000 × 3000, smooth (blurred noise), or all noise. */
async function phonePhoto(sharpness: 'smooth' | 'noise'): Promise<Buffer> {
  const image = sharp({
    create: {
      width: 4000,
      height: 3000,
      channels: 3,
      // The noise covers the whole picture; the background is never seen.
      background: { r: 255, g: 255, b: 255 },
      noise: { type: 'gaussian', mean: 200, sigma: 40 },
    },
  });
  const shaped = sharpness === 'smooth' ? image.blur(3) : image;
  return shaped.jpeg({ quality: 85 }).toBuffer();
}

/** The certificate pages of a PDF, drawn as the render worker draws them. */
async function drawnPages(pdf: Uint8Array): Promise<PrintImage[]> {
  const pages: PrintImage[] = [];
  for await (const page of renderPdfPages(pdf, 'jpeg')) {
    pages.push({ contentType: 'image/jpeg', base64: Buffer.from(page.image).toString('base64') });
  }
  return pages;
}

interface Weight {
  name: string;
  detail: string;
  /** Builds the two certificates' pages, as the worker would (its time is counted). */
  certificates: () => Promise<{ report: PrintImage[]; meter: PrintImage[] }>;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  mkdirSync(dirname(resultFile), { recursive: true });

  const launchStarted = performance.now();
  const renderer: PrintRenderer = await createPrintRenderer();
  const launchMs = performance.now() - launchStarted;

  // A 3-page text PDF (the commissioning report as an engineer's software prints it).
  const report = await renderQuote(spikeQuote(4));
  const reportPdf = await renderer.renderPdf(report.html, report.options);
  const smooth = await phonePhoto('smooth');
  // Two different photos: Chromium writes an image used twice only once.
  const noise = await phonePhoto('noise');
  const noise2 = await phonePhoto('noise');
  const photo = (bytes: Buffer): PrintImage => ({
    contentType: 'image/jpeg',
    base64: bytes.toString('base64'),
  });

  const weights: Weight[] = [
    {
      name: 'none',
      detail: 'no certificate filed',
      certificates: () => Promise.resolve({ report: [], meter: [] }),
    },
    {
      name: 'typical',
      detail: `a ${String(pageCount(reportPdf))}-page PDF report and a smooth 12 MP phone photo`,
      certificates: async () => ({
        report: await drawnPages(reportPdf),
        meter: [photo(smooth)],
      }),
    },
    {
      name: 'heavy',
      detail: 'two 12 MP phone photos of pure noise (the largest a JPEG of that size gets)',
      certificates: () => Promise.resolve({ report: [photo(noise)], meter: [photo(noise2)] }),
    },
  ];

  const kitOf = (pages: { report: PrintImage[]; meter: PrintImage[] }): HandoverKitPrint => {
    const kit = spikeHandoverKit(SERIALS);
    return {
      kit: kit.kit,
      certificates: [
        {
          requirementKey: 'commissioning_report',
          pages: pages.report.length === 0 ? null : pages.report,
        },
        {
          requirementKey: 'net_meter_certificate',
          pages: pages.meter.length === 0 ? null : pages.meter,
        },
      ],
    };
  };

  const results: Record<string, unknown> = {};
  let firstMs: number | null = null;
  for (const weight of weights) {
    const times: number[] = [];
    let bytes = 0;
    let pages = 0;
    for (let run = 0; run <= WARM_RUNS; run++) {
      const started = performance.now();
      const doc = renderHandoverKit(
        kitOf(await weight.certificates()),
        spikeCompany(),
        '2026-12-03',
      );
      const pdf = await renderer.renderPdf(doc.html, doc.options);
      const ms = performance.now() - started;
      if (run === 0) {
        firstMs ??= ms;
        writeFileSync(join(outDir, `kit-${weight.name}.pdf`), pdf);
        bytes = pdf.length;
        pages = pageCount(pdf);
      } else {
        times.push(ms);
      }
    }
    const medianMs = median(times);
    results[weight.name] = {
      detail: weight.detail,
      pages,
      bytes,
      medianMs,
      withinRoute: medianMs < ROUTE_LIMIT_MS,
      withinLimit: bytes <= KIT_LIMIT_BYTES,
    };
    console.log(
      `${weight.name}: ${String(pages)} pages, ${String(Math.round(bytes / 1024))} KB, median ${String(medianMs)} ms`,
    );
  }
  await renderer.close();

  const summary = {
    ranAt: new Date().toISOString(),
    platform: `${process.platform} ${process.arch}, Node ${process.version}`,
    serials: SERIALS,
    coldStart: {
      launchMs: Math.round(launchMs),
      firstKitMs: Math.round(firstMs ?? 0),
    },
    inputs: {
      reportPdfBytes: reportPdf.length,
      smoothPhotoBytes: smooth.length,
      noisePhotoBytes: [noise.length, noise2.length],
    },
    kits: results,
    limits: { routeMs: ROUTE_LIMIT_MS, kitBytes: KIT_LIMIT_BYTES },
  };
  writeFileSync(resultFile, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
