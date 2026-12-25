import { colors } from '@shakti/tokens';
import en from '../messages/en.json';
import { apiFailure } from './api-failure';
import { incomingRequestId } from './request-id';
import { SITE_CLOSED, type Asker } from './site-shut';

/** When a provider, a queue or a phone may ask again: they keep what they have until then. */
const TRY_AGAIN_SECONDS = '600';

/** What a program gets while the site is shut: the error envelope, and when to ask again. */
export function closedForPrograms(request: Request): Response {
  return apiFailure(
    'integration_unavailable',
    incomingRequestId(request.headers),
    { reason: SITE_CLOSED },
    { 'retry-after': TRY_AGAIN_SECONDS },
  );
}

/**
 * What a person gets while the site is shut: a page of its own, with no script and no part of the
 * app, so it shows whatever else is being changed. It names nobody and counts nothing.
 */
function closedPage(): Response {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const { title, body } = en.closed;
  const look = (mode: 'light' | 'dark') =>
    `:root{color-scheme:light dark}body{background:${colors.bg[mode]};color:${colors.text[mode]}}p{color:${colors['text-muted'][mode]}}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style nonce="${nonce}">
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;line-height:1.5}
main{max-width:28rem;padding:3rem 1rem}
h1{font-size:1.5rem;margin:0 0 .5rem}
p{margin:0}
${look('light')}
@media (prefers-color-scheme:dark){${look('dark')}}
</style>
</head>
<body><main><h1>${title}</h1><p>${body}</p></main></body>
</html>
`;
  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': TRY_AGAIN_SECONDS,
      'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    },
  });
}

/**
 * What a screen's own call gets while the site is shut. Next.js hands the words of a plain text
 * failure to the screen as the call's error, and only when the type is written exactly like this.
 */
function closedForScreens(): Response {
  return new Response(SITE_CLOSED, {
    status: 503,
    headers: {
      'content-type': 'text/plain',
      'cache-control': 'no-store',
      'retry-after': TRY_AGAIN_SECONDS,
    },
  });
}

/** The closed answer, in the form the one who asked can read. */
export function closedAnswer(asker: Asker, request: Request): Response {
  if (asker === 'program') return closedForPrograms(request);
  return asker === 'screen' ? closedForScreens() : closedPage();
}
