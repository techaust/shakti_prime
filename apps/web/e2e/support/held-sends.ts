import { expect, type Page, type Route } from '@playwright/test';

/** In the page: tells the test the action of each send whose answer gives a number's moment. */
function noteNumberActions(): void {
  const note = (window as unknown as { noteNumberAction: (action: string) => Promise<void> })
    .noteNumberAction;
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await send(input, init);
    const action = new Headers(init?.headers).get('next-action');
    if (action !== null) {
      response
        .clone()
        .text()
        .then(
          (answer) => (answer.includes('"dialledAt"') ? note(action) : undefined),
          // The page went away meanwhile.
          () => undefined,
        );
    }
    return response;
  };
}

/**
 * Holds some of what a calling workspace sends to the server, until released or dropped, so a step
 * can act while an answer is on its way. Every send is kept, held or not. The page sends one thing
 * at a time, so whatever follows a held send waits too, and goes in the order it was asked for.
 */
export async function heldSends(page: Page, path: '/calling' | '/converting') {
  let matches: ((body: string) => boolean) | undefined;
  let waiting: Route[] = [];
  // The lead named by the page's last send: the open one, once its parts are read.
  let latest = '';
  const sent: { body: string; action: string | undefined }[] = [];
  // Asking for a number carries only the lead, as reading it does, so its sends are told by their
  // action's id: the one whose answer gives the moment a number was shown. The page reads its own
  // copy of each answer: the browser often keeps no body of a streamed answer for `response.text()`.
  let numberAction: string | undefined;
  await page.exposeFunction('noteNumberAction', (action: string) => {
    numberAction = action;
  });
  await page.addInitScript(noteNumberActions);
  await page.evaluate(noteNumberActions);
  await page.route(`**${path}*`, async (route) => {
    const body = route.request().method() === 'POST' ? (route.request().postData() ?? '') : '';
    if (body !== '') sent.push({ body, action: route.request().headers()['next-action'] });
    latest = /"opportunityId":"([^"]+)"/.exec(body)?.[1] ?? latest;
    if (matches?.(body) === true) waiting.push(route);
    else await route.fallback();
  });
  const end = async (each: (route: Route) => Promise<void>) => {
    matches = undefined;
    const held = waiting;
    waiting = [];
    await Promise.all(held.map(each));
  };
  const withField = (name: string) =>
    sent.filter(({ body }) => body.includes(`"${name}"`)).map(({ body }) => body);
  return {
    /** The outcomes sent to be saved. */
    outcomes: () => withField('dispositionId'),
    /** The suggestions sent to be approved, rejected or dismissed. */
    decisions: () => withField('itemId'),
    /**
     * The leads a number was asked for, each named once, in the order asked. Read it once a number
     * has been shown: until then no send is known to ask for one.
     */
    numbers: async (): Promise<string[]> => {
      await expect.poll(() => numberAction).toBeDefined();
      const leads = sent
        .filter(({ action }) => action === numberAction)
        .map(({ body }) => /"opportunityId":"([^"]+)"/.exec(body)?.[1] ?? '');
      return [...new Set(leads)];
    },
    /** Holds the outcomes sent from now on. */
    holdOutcomes: () => {
      matches = (body) => body.includes('"dispositionId"');
    },
    /** Holds what is sent for any lead but the open one. */
    holdOtherLeads: () => {
      const open = latest;
      if (open === '') throw new Error('no lead has opened since the sends are watched');
      matches = (body) => body.includes('"opportunityId"') && !body.includes(open);
    },
    /** Waits until a send is held. */
    held: () => expect.poll(() => waiting.length).toBeGreaterThan(0),
    release: () => end((route) => route.fallback()),
    drop: () => end((route) => route.abort()),
  };
}
