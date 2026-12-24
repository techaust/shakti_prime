import { errorWordsText } from '../../../i18n/error-words-file';

/**
 * The error sentences as one file (`i18n/error-words-file.ts`). It holds the catalogue's sentences
 * and nothing about a person or a company, so it needs no session. Its name changes whenever a
 * sentence does, so a browser keeps it for good. The name of another version is answered with
 * nothing, never with this version's sentences: a page open since before a release says its short
 * set instead (`short-errors.ts`).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const text = errorWordsText((await params).file);
  if (text === undefined) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(text, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
