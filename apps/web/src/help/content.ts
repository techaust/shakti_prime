// The help files, read on the server (HP1, docs/03-roadmap-appendix/phase7.md §4): a screen's help
// for the panel and a role's one-page guide for print, each read once per process and kept. Only
// a name of the registry builds a path, so nothing a caller sends picks a file.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseHelp, type HelpDocument } from './markdown';
import { GUIDES, type Guide } from '@shakti/contracts';
import { isHelpRoute, isHelpScreen } from './registry';

/** Where the help files are, from the app's folder (the hosted function carries them too). */
export const HELP_DIR = 'help';

const kept = new Map<string, Promise<HelpDocument>>();

function read(file: string): Promise<HelpDocument> {
  let doc = kept.get(file);
  if (doc === undefined) {
    doc = readFile(join(process.cwd(), HELP_DIR, file), 'utf8').then(
      (source) => parseHelp(source, isHelpRoute).document,
    );
    // A failed read is tried again next time rather than kept.
    void doc.catch(() => kept.delete(file));
    kept.set(file, doc);
  }
  return doc;
}

/** The help of one screen of the registry (`HELP_SCREENS`). */
export function screenHelp(screen: string): Promise<HelpDocument> {
  if (!isHelpScreen(screen)) throw new Error(`no help for ${screen}`);
  return read(`${screen}.md`);
}

/** One role's guide. */
export function guideHelp(guide: Guide): Promise<HelpDocument> {
  if (!GUIDES.includes(guide)) throw new Error(`no guide ${guide}`);
  return read(join('guides', `${guide}.md`));
}
