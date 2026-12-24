/**
 * Where a route's answer leads: by its own header, or as Next.js reads the redirect a route throws.
 * An answer that leads nowhere is told by its status, so that a comparison names it.
 */
export async function leadsTo(answer: Promise<Response>): Promise<string> {
  try {
    const response = await answer;
    return response.headers.get('location') ?? `answered ${String(response.status)}`;
  } catch (thrown) {
    const digest = (thrown as { digest?: unknown }).digest;
    if (typeof digest !== 'string' || !digest.startsWith('NEXT_REDIRECT;')) throw thrown;
    return digest.split(';').slice(2, -2).join(';');
  }
}
