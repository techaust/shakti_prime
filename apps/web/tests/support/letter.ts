import { expect } from 'vitest';

const words = (text: string): string[] => text.match(/[\p{L}\p{N}]+/gu) ?? [];

/** What a letter's page says, its markup and its head taken off. */
function said(page: string): string {
  return page
    .replace(/<head>[\s\S]*<\/head>/, '')
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

/**
 * That a mail's two forms are one letter: the same words in the same order, and the same one
 * address, or none. The page loads nothing: no picture, font, script, style sheet or frame.
 */
export function expectSameLetter(mail: { text: string; html?: string }, url?: string): void {
  const page = mail.html ?? '';
  const addresses = url === undefined ? [] : [url];
  expect(mail.text.match(/https?:\/\/\S+/g) ?? []).toEqual(addresses);
  expect(Array.from(page.matchAll(/ href="([^"]*)"/g), ([, to]) => to)).toEqual(
    addresses.map((to) => to.replaceAll('&', '&amp;')),
  );
  expect(page.match(/https?:/g) ?? []).toHaveLength(addresses.length);
  expect(words(said(page))).toEqual(
    words(url === undefined ? mail.text : mail.text.replace(url, '')),
  );
  expect(page).not.toMatch(/<(img|link|script|style|iframe|svg|video|form)|src=|url\(|@import/i);
}
