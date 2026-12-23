import { expect, type Page, type Route } from '@playwright/test';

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
  const sent: string[] = [];
  await page.route(`**${path}*`, async (route) => {
    const body = route.request().method() === 'POST' ? (route.request().postData() ?? '') : '';
    if (body !== '') sent.push(body);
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
  return {
    /** The outcomes sent to be saved. */
    outcomes: () => sent.filter((body) => body.includes('"dispositionId"')),
    /** The suggestions sent to be approved, rejected or dismissed. */
    decisions: () => sent.filter((body) => body.includes('"itemId"')),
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
