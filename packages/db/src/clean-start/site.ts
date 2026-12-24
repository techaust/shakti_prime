import { ClosedResponse } from '@shakti/contracts';
import { refuse } from './refusal';

/** How old an answer may be, by the database's clock: a kept page is not the site's answer. */
const FRESH_MS = 60_000;
/** The site runs in several instances at once, and each answers for itself. */
const TIMES_ASKED = 3;

/**
 * Refuses unless the site says that it is shut, each time it is asked: status 503 with exactly the
 * body of `ClosedResponse`, made just now. A redirect, a fault, a gateway's own 503 page and
 * silence are not that answer. Answers the commit the site runs, the same each time.
 */
export async function assertSiteShut(
  ask: typeof fetch,
  site: string,
  now: Date,
): Promise<string | null> {
  const commits = new Set<string | null>();
  for (let i = 0; i < TIMES_ASKED; i += 1) {
    let status: number;
    let text: string;
    try {
      const response = await ask(`${site}/api/v1/health`, {
        redirect: 'manual',
        cache: 'no-store',
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      });
      status = response.status;
      text = await response.text();
    } catch (error) {
      refuse('site-unreadable', 'no answer came', error);
    }
    if (status !== 503) refuse('site-serves', `it answered ${String(status)}`);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      refuse('site-unreadable', 'not an answer of the app');
    }
    const answer = ClosedResponse.safeParse(body);
    if (!answer.success) {
      const says = (body as { status?: unknown } | null)?.status;
      if (says !== 'closed') refuse('site-serves', 'it answered, and not that it is shut');
      refuse('site-unreadable', 'not the whole answer');
    }
    if (Math.abs(now.getTime() - Date.parse(answer.data.time)) > FRESH_MS) {
      refuse('site-unreadable', `it was made at ${answer.data.time}`);
    }
    commits.add(answer.data.commit);
  }
  const [commit = null, other] = [...commits];
  if (other !== undefined) refuse('site-unreadable', 'two commits answer at once');
  return commit;
}
