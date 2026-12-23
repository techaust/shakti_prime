import { expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * A stand-in for Cloudflare's Turnstile script in the browser. The real widget loads frames from
 * Cloudflare that hold a page's load event until they finish, and on a slow link they held
 * journeys past their time limits; the journeys test the BOS, not Cloudflare's frame. The stand-in
 * answers `render` with the hidden `cf-turnstile-response` field the real widget fills, and a new
 * value after `reset`. The server still checks every answer with Cloudflare (with the published
 * test secret, which accepts any answer), so the sign-in path is the real one past the browser.
 *
 * `at once` answers as soon as it is drawn. `held` gives no answer until the journey asks for it
 * (`answerTurnstile`), which stands for a check that is slow, that waits for the person, or that
 * never answers. What the real widget does with the look asked of it, no stand-in can show.
 */
type Answers = 'at once' | 'held';

const standIn = (answers: Answers) => `(() => {
  const held = ${String(answers === 'held')};
  const fields = [];
  window.e2eAnswerTurnstile = () => {
    for (const field of fields) field.value = 'e2e-late-' + Date.now();
  };
  window.turnstile = {
    render(container, options) {
      const field = document.createElement('input');
      field.type = 'hidden';
      field.name = 'cf-turnstile-response';
      field.value = held ? '' : 'e2e-' + ((options && options.action) || 'widget') + '-' + Date.now();
      container.appendChild(field);
      fields.push(field);
      return String(fields.length - 1);
    },
    reset(id) {
      const field = fields[Number(id)];
      if (field) field.value = held ? '' : 'e2e-again-' + Date.now();
    },
  };
  if (typeof window.onTurnstileReady === 'function') window.onTurnstileReady();
})();`;

/**
 * Serves the stand-in in place of Cloudflare's script for every page of the context. A journey
 * that wants another answer calls it again before it opens the page: the last one serves.
 */
export async function standInForTurnstile(
  context: BrowserContext,
  answers: Answers = 'at once',
): Promise<void> {
  await context.route('https://challenges.cloudflare.com/turnstile/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: standIn(answers) }),
  );
}

/** Gives the answer a `held` stand-in keeps back, once the page has drawn the check. */
export async function answerTurnstile(page: Page): Promise<void> {
  await expect(page.locator('input[name="cf-turnstile-response"]')).toBeAttached();
  await page.evaluate(() => {
    (window as unknown as { e2eAnswerTurnstile: () => void }).e2eAnswerTurnstile();
  });
}

/** The robot check's answer in a form as the browser sends it. */
const ANSWER_SENT = /(name="[^"]*cf-turnstile-response"\r\n\r\n)([^\r]*)/;

/**
 * Lets each answer count once, as the vendor does and its test secret does not: a form that brings
 * an answer another form has brought reaches the server without one, which refuses it.
 */
export async function takeEachAnswerOnce(page: Page): Promise<void> {
  const taken = new Set<string>();
  await page.route('**/*', async (route) => {
    const request = route.request();
    const sent = request.method() === 'POST' ? request.postData() : null;
    const answer = sent === null ? undefined : ANSWER_SENT.exec(sent)?.[2];
    if (sent === null || answer === undefined || answer === '') return route.fallback();
    if (!taken.has(answer)) {
      taken.add(answer);
      return route.fallback();
    }
    return route.fallback({ postData: sent.replace(ANSWER_SENT, '$1') });
  });
}
