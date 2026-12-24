import type { FileStore } from '../ports/file-store';

/** What names the keys of a file: where its bytes are, and where its upload was. */
export interface KeyedFile {
  key: string;
  /** The upload's own key, once a checked copy replaced it or the checks refused it. */
  originalKey?: string | null | undefined;
  contentType: string;
}

const EXTENSION = /\.([A-Za-z0-9]+)$/;

/** A file's key without its extension, and without the mark of its checked copy. */
export function keyStem(file: KeyedFile): string {
  return (file.originalKey ?? file.key).replace(EXTENSION, '').replace(/-checked$/, '');
}

/** The folder where a masked PDF's pages wait, beside the upload, until the last one is done. */
export function pagesFolder(file: KeyedFile): string {
  return `${keyStem(file)}-checked/`;
}

/**
 * Every key a file's bytes may stand under: its own, its upload's, and the checked copy's, which
 * the checks store before the row names it. A picture's checked copy is a JPEG or keeps its type.
 * The one list an erasure, a retention sweep and a refusal delete by, so none forgets a copy.
 */
export function namedKeys(file: KeyedFile): string[] {
  const upload = file.originalKey ?? file.key;
  const keys = new Set([file.key, upload]);
  // Only an upload goes through the checks, and only a picture, a PDF or a recording is changed.
  if (/^(?:image|audio|video)\/|^application\/pdf$/.test(file.contentType)) {
    const extension = EXTENSION.exec(upload)?.[1];
    if (extension !== undefined) keys.add(`${keyStem(file)}-checked.${extension}`);
    if (file.contentType.startsWith('image/')) keys.add(`${keyStem(file)}-checked.jpg`);
  }
  return [...keys];
}

/** `namedKeys()` with the masked pages kept for a PDF, as the store lists them. */
export async function storedKeysOf(store: FileStore, file: KeyedFile): Promise<string[]> {
  const keys = namedKeys(file);
  if (file.contentType !== 'application/pdf') return keys;
  for (let after: string | undefined; ;) {
    const page = await store.list(pagesFolder(file), after === undefined ? {} : { after });
    keys.push(...page.keys.map((k) => k.key));
    if (page.next === undefined) return keys;
    after = page.next;
  }
}
