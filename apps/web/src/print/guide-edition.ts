// Which edition of a role's guide this app prints (HP1): a hash of the page exactly as the render
// worker hands it to Chromium, so it covers the guide's Markdown, the template and its words, the
// styles with their colour tokens and the fonts embedded in them. An unchanged guide keeps its
// edition, and its file is found again (`help.guide.request`); any change to one makes a new one.
import type { Guide } from '@shakti/contracts';
import { sha256Hex } from '@shakti/domain';
import { guideHelp } from '../help/content';
import { guideFileName, renderGuide, type GuidePrint } from './guide-template';

export function editionOf(guide: GuidePrint): string {
  const printed = [guideFileName(guide.title), renderGuide(guide)];
  return sha256Hex(new TextEncoder().encode(JSON.stringify(printed)));
}

const kept = new Map<Guide, Promise<string>>();

/** One guide's edition, worked out once per process, as its Markdown and the fonts are read. */
export function guideEdition(guide: Guide): Promise<string> {
  let edition = kept.get(guide);
  if (edition === undefined) {
    edition = guideHelp(guide).then(editionOf);
    // A failed read is tried again next time rather than kept.
    void edition.catch(() => kept.delete(guide));
    kept.set(guide, edition);
  }
  return edition;
}
