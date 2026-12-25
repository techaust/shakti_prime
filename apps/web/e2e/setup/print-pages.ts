// The print templates' own pages for the snapshot journey (`e2e/print.spec.ts`), written by the
// seed on the host: the templates read the message catalogue and the font files, which the
// Playwright runner does not load, so the spec opens these files instead. Fixed data only (the
// print spike's), with a logo and a letterhead in plain colours.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PrintImage } from '../../src/print/company';
import type { PrintDocument } from '../../src/print/paper';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import {
  longestLabels,
  spikeBinLabels,
  spikeCompany,
  spikeHandoverKit,
  spikeLabels,
  spikePackageLabels,
  spikeProforma,
  spikeQuote,
} from '../../src/print/fixtures/spike-documents';
import { longCancelledPapers, papers, papersByLength } from '../../src/print/fixtures/papers';
import { interFontFaces } from '../../src/print/styles';
import { renderHandoverKit } from '../../src/print/handover-kit-template';
import { parseHelp } from '../../src/help/markdown';
import { GUIDES } from '@shakti/contracts';
import { isHelpRoute } from '../../src/help/registry';
import { renderGuide } from '../../src/print/guide-template';
import { renderDiscomPack } from '../../src/print/discom-pack-template';
import { fixtureDiscomPackPrint } from '../../src/print/fixtures/discom-pack';
import { renderLabelsHtml } from '../../src/print/label-template';
import { renderLetterheadProof } from '../../src/print/letterhead-proof-template';
import { renderProforma } from '../../src/print/proforma-template';
import { renderQuote } from '../../src/print/quote-template';
import { solidPng } from '../support/png';

/** Where the pages go; `print.spec.ts` reads them by these names. */
export const PRINT_PAGES_DIR = join(import.meta.dirname, '..', '.print');
export const PRINT_PAGES = [
  'quote',
  'proof',
  'label-serial',
  'label-bin',
  'label-package',
  'proforma',
  'handover-kit',
  // J10: the pack for the electricity company.
  'discom-pack',
] as const;

/** HP1: a role's one-page guide from its Markdown, as `help.spec.ts` prints and counts it. */
function guidePage(guide: string): PrintDocument {
  const source = readFileSync(
    join(import.meta.dirname, '..', '..', 'help', 'guides', `${guide}.md`),
    'utf8',
  );
  return renderGuide(parseHelp(source, isHelpRoute).document);
}

const picture = (width: number, height: number, colour: [number, number, number]): PrintImage => ({
  contentType: 'image/png',
  base64: solidPng(width, height, colour).toString('base64'),
});

/**
 * Every paper of `papers.ts`, every guide, the papers of lines at every length and the long cancelled
 * papers, each with the
 * options it is printed with, in one file (`e2e/support/papers.ts` reads it). The fonts, the same in
 * all of them, are written once.
 */
async function writePapers(): Promise<void> {
  const images = {
    logo: picture(160, 160, [94, 106, 210]),
    letterhead: picture(1800, 200, [246, 246, 248]),
    photo: picture(1200, 1600, [232, 236, 240]),
  };
  const fonts = interFontFaces();
  const footFont = fonts.split('\n')[0] ?? '';
  const slim = ({ html, options }: PrintDocument): PrintDocument => ({
    html: html.replace(fonts, () => '@@FONTS@@'),
    options: {
      ...options,
      ...(options.footerTemplate === undefined
        ? {}
        : { footerTemplate: options.footerTemplate.replace(footFont, () => '@@FOOT-FONT@@') }),
    },
  });
  const named: Record<string, PrintDocument> = {};
  for (const [name, make] of Object.entries(papers(images))) named[name] = slim(await make());
  for (const guide of GUIDES) named[`guide-${guide}`] = slim(guidePage(guide));
  const byLength = (await papersByLength(images)).map(({ last, paper }) => ({
    last,
    paper: slim(paper),
  }));
  const cancelled = (await longCancelledPapers(images)).map(({ on, paper }) => ({
    on,
    paper: slim(paper),
  }));
  writeFileSync(
    join(PRINT_PAGES_DIR, 'papers.json'),
    JSON.stringify({ fonts, footFont, named, byLength, cancelled }),
  );
}

export async function writePrintPages(): Promise<void> {
  const company = spikeCompany({
    logo: picture(160, 160, [94, 106, 210]),
    letterhead: picture(1800, 200, [246, 246, 248]),
  });
  const pages: Record<(typeof PRINT_PAGES)[number], string> = {
    quote: (await renderQuote({ ...spikeQuote(1), company })).html,
    proof: (
      await renderLetterheadProof({
        company,
        upiId: spikeProforma().upiId,
        printedOn: '2026-10-04',
      })
    ).html,
    // Q1: each label kind on the stock its workshop default names.
    'label-serial': await renderLabelsHtml(
      spikeLabels(1),
      WORKSHOP_DEFAULTS.labels.sizeByKind.serial,
    ),
    'label-bin': await renderLabelsHtml(spikeBinLabels(1), WORKSHOP_DEFAULTS.labels.sizeByKind.bin),
    'label-package': await renderLabelsHtml(
      spikePackageLabels(1),
      WORKSHOP_DEFAULTS.labels.sizeByKind.package,
    ),
    // FN1: the proforma, on the same letterhead.
    proforma: (await renderProforma({ ...spikeProforma(), company })).html,
    // J11: the handover kit, with six warranty cards and its commissioning report as a photo.
    'handover-kit': renderHandoverKit(
      spikeHandoverKit(6, picture(1200, 1600, [232, 236, 240])),
      company,
      '2026-12-03',
    ).html,
    // J10: the pack's four parts, on the same letterhead.
    'discom-pack': renderDiscomPack({ ...fixtureDiscomPackPrint(), company }).html,
  };
  mkdirSync(PRINT_PAGES_DIR, { recursive: true });
  await writePapers();
  for (const name of PRINT_PAGES) writeFileSync(join(PRINT_PAGES_DIR, `${name}.html`), pages[name]);
  // INV-07: the longest words each kind of label can hold, measured rather than pictured.
  for (const widest of [false, true]) {
    const longest = longestLabels(widest);
    for (const kind of ['serial', 'bin', 'package'] as const) {
      writeFileSync(
        join(PRINT_PAGES_DIR, `label-${kind}-${widest ? 'widest' : 'longest'}.html`),
        await renderLabelsHtml(longest[kind], WORKSHOP_DEFAULTS.labels.sizeByKind[kind]),
      );
    }
  }
  // HP1: the role guides.
  for (const guide of GUIDES) {
    writeFileSync(join(PRINT_PAGES_DIR, `guide-${guide}.html`), guidePage(guide).html);
  }
}
