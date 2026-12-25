import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import en from '../../messages/en.json';
import { CompaniesInViewProvider } from '../components/screens/opened-for';

// For the tests of a page: its markup as the server sends it, with its own async parts awaited and
// the words of the catalogue. The page's reads are the test's stand-ins.

/** `next-intl/server` for a page under test. */
export const serverWords = {
  getTranslations: (namespace: never) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace, timeZone: 'Asia/Kolkata' }),
    ),
};

/** The companies the frame round the page names: those the test's own caller has in view. */
const companiesInView = async (): Promise<readonly number[]> =>
  import('../auth/current-principal')
    .then(({ currentSession }) => currentSession())
    .then(
      (session) => session?.principal?.entityIds ?? [],
      () => [],
    );

/** The page as text a test reads: no comments of React's, and plain apostrophes. */
export async function pageMarkup(page: ReactNode): Promise<string> {
  const companies = await companiesInView();
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CompaniesInViewProvider companies={companies}>{page}</CompaniesInViewProvider>
    </NextIntlClientProvider>,
  );
  const parts: string[] = [];
  for await (const part of prelude) parts.push(String(part));
  return parts
    .join('')
    .replaceAll(/<!--.*?-->/g, '')
    .replaceAll('&#x27;', "'")
    .replaceAll('&amp;', '&');
}
