import { closedForPrograms, closedPage } from '../../closed-answer';
import { siteShut } from '../../site-shut';

export const dynamic = 'force-dynamic';

/**
 * The closed answer the proxy gives to every request while the owner has shut the site
 * (`src/site-shut.ts`), before any other route of the app runs. With the site open there is nothing
 * at this address.
 */
function closed(request: Request): Response {
  if (!siteShut()) return new Response(null, { status: 404 });
  return new URL(request.url).searchParams.get('as') === 'json'
    ? closedForPrograms(request)
    : closedPage();
}

export {
  closed as DELETE,
  closed as GET,
  closed as OPTIONS,
  closed as PATCH,
  closed as POST,
  closed as PUT,
};
