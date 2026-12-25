import { expect, type APIResponse, type Page } from '@playwright/test';

export interface Answer {
  kind: string;
  text: string;
}

/**
 * Every page, page part and action answer the server sends from now on under the paths `of` names,
 * read before the browser has it: a streamed answer's text is lost to a listener once the page
 * moves on.
 */
export async function answersOf(
  page: Page,
  of: RegExp,
): Promise<{ answers: Answer[]; allRead: () => Promise<void> }> {
  const answers: Answer[] = [];
  let unread = 0;
  await page.route(
    ({ pathname }) => of.test(pathname),
    async (route) => {
      const request = route.request();
      unread += 1;
      let response: APIResponse;
      try {
        response = await route.fetch({ maxRedirects: 0 });
        answers.push({
          kind: request.method() === 'POST' ? 'action' : request.resourceType(),
          text: await response.text(),
        });
      } catch (e) {
        // The browser is told, and the journey fails there and then with the address.
        await route.abort().catch(() => undefined);
        throw new Error(`${request.method()} ${request.url()} gave no answer`, { cause: e });
      } finally {
        unread -= 1;
      }
      // Given up by the page meanwhile, it never reached the browser.
      await route.fulfill({ response }).catch(() => undefined);
    },
  );
  return {
    answers,
    // An answer still on its way is waited for, so none goes unread. Counted here, since the wait of
    // `unrouteAll` never ends when the page gave up a part whose answer was being handed over.
    allRead: async () => {
      await expect.poll(() => unread, { message: 'every answer is read' }).toBe(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    },
  };
}
