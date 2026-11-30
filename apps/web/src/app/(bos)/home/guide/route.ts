import { currentPrincipal } from '../../../../auth/current-principal';
import { guideHelp } from '../../../../help/content';
import { guideFor, type Guide } from '../../../../help/registry';
import { guideFileName, renderGuide } from '../../../../print/guide-template';
import { sharedPrintRenderer } from '../../../../print/renderer';

export const dynamic = 'force-dynamic';
/**
 * Seconds. A cold start unpacks the serverless Chromium (a few seconds) before the page prints, as
 * the render worker's does (ADR 0009); each guide prints once per instance and is kept.
 */
export const maxDuration = 60;

/** Each guide's PDF, printed once per process: the guides change only with a deploy. */
const printed = new Map<Guide, Promise<Buffer>>();

function guidePdf(guide: Guide): Promise<Buffer> {
  let pdf = printed.get(guide);
  if (pdf === undefined) {
    pdf = guideHelp(guide).then(async (help) => {
      const page = renderGuide(help);
      return (await sharedPrintRenderer()).renderPdf(page.html, page.options);
    });
    // A failed print is tried again next time rather than kept.
    void pdf.catch(() => printed.delete(guide));
    printed.set(guide, pdf);
  }
  return pdf;
}

/**
 * `GET /home/guide` (HP1, docs/03-roadmap-appendix/phase7.md §4, BLUEPRINT §15): the one-page guide
 * of the caller's own role, printed light from its Markdown through the guide template (ADR 0009)
 * and saved as a file. A role with no guide (HR Admin) answers 404, a signed-out request 401.
 * Every person reads only their own role's guide; none holds anything but the help's words.
 */
export async function GET(): Promise<Response> {
  let principal;
  try {
    principal = await currentPrincipal();
  } catch {
    return new Response(null, { status: 401 });
  }
  if (principal === undefined) return new Response(null, { status: 401 });
  const guide = guideFor(principal.roleKey);
  if (guide === undefined) return new Response(null, { status: 404 });
  const [pdf, help] = await Promise.all([guidePdf(guide), guideHelp(guide)]);
  return new Response(new Uint8Array(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${guideFileName(help.title)}"`,
      'cache-control': 'private, no-store',
    },
  });
}
