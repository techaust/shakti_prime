import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { expectAligned } from './alignment';

/** WCAG 2.1 levels A and AA, the bar docs/08-design-system.md §9 sets for every screen. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Parts of a page axe does not judge, each with its reason. The bot-check widget is Cloudflare's
 * own frame on another origin: its markup is not ours to change, and the form around it carries
 * the labels and the error text.
 */
const ALWAYS_EXCLUDED = ['iframe[src*="challenges.cloudflare.com"]'];

export interface AxeOptions {
  /** Further CSS selectors to leave out; each call site says why in a comment. */
  exclude?: string[];
  /**
   * Frames taken off the page before axe runs, because axe cannot run inside them: a sandboxed
   * frame with no scripts never answers axe's frame handshake, and the run waits until the test
   * times out. Each call site says why in a comment; take the page's screenshot first.
   */
  removeFrames?: string;
  /**
   * Checks only this part of the page. For an open modal menu or dialog: Radix hides the rest of
   * the page from assistive technology and keeps focus inside, so the rest is checked closed.
   */
  include?: string;
}

/** How long `waitUntilStill` waits at most, and for how many frames in a row nothing may move. */
export const STILL_WAIT = { limitMs: 2_000, stillFrames: 3 } as const;

/**
 * Runs in the page: resolves once no CSS animation or transition that ends is running and every
 * notice on show is mounted and fully opaque, for `stillFrames` frames in a row, or after
 * `limitMs` whatever moves, so it cannot hang a journey. A notice starts its fade a frame or two
 * after it is marked mounted, so one look at the animations can miss it (`channels.spec.ts`,
 * STATUS); frames in a row catch most of it, and a notice can sit in the page before its fade has
 * started, which no look at the animations sees, so its own opacity is read too (p3-fixes
 * integration). A notice leaving or hidden behind others stays at 0 and is not waited for. An
 * animation that never ends (a spinner) is left running, and a finished one that holds its last
 * frame does not count. Self-contained, since Playwright sends its source to the page.
 */
export async function waitUntilStill(options: {
  limitMs: number;
  stillFrames: number;
}): Promise<'still' | 'moving'> {
  const deadline = performance.now() + options.limitMs;
  // A frame, or 50 ms where the page draws no frames, so the loop always moves on.
  const nextFrame = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 50);
      requestAnimationFrame(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  const noticeFading = () =>
    Array.from(document.querySelectorAll('[data-sonner-toast]')).some(
      (notice) =>
        notice.getAttribute('data-visible') !== 'false' &&
        notice.getAttribute('data-removed') !== 'true' &&
        (notice.getAttribute('data-mounted') !== 'true' ||
          getComputedStyle(notice).opacity !== '1'),
    );
  const moving = () =>
    noticeFading() ||
    document
      .getAnimations()
      .some(
        (a) =>
          (a.playState === 'running' || a.pending) &&
          a.effect?.getComputedTiming().endTime !== Infinity,
      );
  let still = 0;
  while (performance.now() < deadline) {
    await nextFrame();
    still = moving() ? 0 : still + 1;
    if (still >= options.stillFrames) return 'still';
  }
  return 'moving';
}

/**
 * Runs in the page: notices show and leave at once, without their fade, until the sheet it returns
 * is taken off again. A notice leaves on its own after four seconds, so its fade out can begin
 * after `waitUntilStill` found the page still and while axe measures, and axe then reads its
 * half-faded colours as low contrast (the phone's `tally-read-again.spec.ts`, 22-12-2026). Without
 * the fade a notice is either opaque, and checked, or gone. A constructed sheet, which the page's
 * content security policy allows. Self-contained, since Playwright sends its source to the page.
 */
export function withoutNoticeFades(): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('[data-sonner-toast] { transition: none !important; }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return sheet;
}

/** Runs in the page: takes off the sheet `withoutNoticeFades` put on it. */
export function withNoticeFades(sheet: CSSStyleSheet): void {
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
}

/**
 * The failure message for axe's violations. When the page was still moving after the wait, it
 * says so: a colour measured mid-fade reads as low contrast (p3-fixes review, finding 3).
 */
export function violationsMessage(settled: 'still' | 'moving'): string {
  const message = 'accessibility violations (WCAG 2.1 A and AA)';
  if (settled === 'still') return message;
  return `${message}; the page was still moving after ${String(STILL_WAIT.limitMs)} ms, so a colour may have been measured mid-fade`;
}

/**
 * Fails the test with every WCAG 2.1 A or AA violation axe finds on the page as it stands, and
 * with every button out of line with the box beside it (`expectAligned`, docs/08-design-system.md
 * §6), within `include` when it is given.
 */
export async function expectNoAxeViolations(page: Page, options: AxeOptions = {}): Promise<void> {
  if (options.removeFrames !== undefined) {
    await page.locator(options.removeFrames).evaluateAll((frames) => {
      for (const frame of frames) frame.remove();
    });
  }
  // A dialog or a notice fading in shows its colours blended with the page behind it, which axe
  // would measure as low contrast: wait until the page is still and every notice on show is
  // mounted and opaque (`waitUntilStill`), with no notice able to fade out while axe measures.
  const noFades = await page.evaluateHandle(withoutNoticeFades);
  const settled = await page.evaluate(waitUntilStill, STILL_WAIT);
  // Next streams a page's metadata after its body, so <title> can still be empty when the page
  // looks finished; axe would then report document-title (phone stock card, 28-11-2026).
  await expect(page).toHaveTitle(/\S/);
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (options.include !== undefined) builder = builder.include(options.include);
  // With the frames gone, axe runs in the page alone: its cross-frame step opens a blank page to
  // merge frame results, which on the longest page now and then never opens.
  if (options.removeFrames !== undefined) builder = builder.setLegacyMode(true);
  for (const selector of [...ALWAYS_EXCLUDED, ...(options.exclude ?? [])]) {
    builder = builder.exclude(selector);
  }
  const { violations } = await builder.analyze();
  await page.evaluate(withNoticeFades, noFades);
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary ?? ''}`),
  }));
  expect(summary, violationsMessage(settled)).toEqual([]);
  await expectAligned(page, options.include);
}
