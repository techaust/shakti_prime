import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';

/**
 * The answer of a file's address that has no file for the person who asks. A link opens it in the
 * tab, so it says so in a sentence instead of showing an empty page.
 */
export function noFile(): Response {
  const t = createTranslator({ locale: 'en', messages: en, namespace: 'errors' });
  return new Response(t('not_found'), {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store' },
  });
}
