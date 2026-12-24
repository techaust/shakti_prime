import { createHash } from 'node:crypto';
import en from '../../messages/en.json';

// Every `errors.*` sentence as one file, read on the server only: `app/error-words/[file]/route.ts`
// serves it under a name made from its content, and a browser asks for it once and keeps it
// (`error-words.ts`), so no page carries the sentences.

/** Where the file is served (`app/error-words/[file]/route.ts`). */
export const ERROR_WORDS_PATH = '/error-words';

let built: { text: string; name: string } | undefined;

function errorWords(): { text: string; name: string } {
  if (built === undefined) {
    const text = JSON.stringify(en.errors);
    const version = createHash('sha256').update(text).digest('hex').slice(0, 16);
    built = { text, name: `${version}.json` };
  }
  return built;
}

/** The file's text, when `name` is the name of this version; another version is not known here. */
export function errorWordsText(name: string): string | undefined {
  const words = errorWords();
  return name === words.name ? words.text : undefined;
}

/** The address of this version's file. */
export function errorWordsHref(): string {
  return `${ERROR_WORDS_PATH}/${errorWords().name}`;
}
