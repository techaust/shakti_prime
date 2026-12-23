'use server';

import { PaletteSearchInput, type RecordSearchDto } from '@shakti/contracts';
import { executeQuery, searchRecordsAcross } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import { foundWords, type FoundWords } from '../shell/found-words';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/** Hits of each kind the palette shows: a short list the eye takes in, not a page. */
const HITS_PER_KIND = 8;

/** What the search found, with the words the box shows of each record, by its entry's id. */
export interface PaletteAnswer {
  found: RecordSearchDto;
  words: Record<string, FoundWords>;
}

/**
 * The ⌘K palette's search (docs/08-design-system.md §6, PRD RPT-03): the customers, quotes,
 * orders, projects, dispatches, purchase orders, vendors and serials that match the typed text
 * and, for a user administrator, the team members. A kind the caller may not read is empty, not
 * refused, so a person who cannot see team members still finds their customers.
 */
export async function searchPalette(rawInput: unknown): Promise<ActionResult<PaletteAnswer>> {
  return toResult('searchPalette', async () => {
    const principal = await signedIn();
    const { q } = parseInput(PaletteSearchInput, rawInput);
    const { requestId } = await requestMeta();
    const found = await searchRecordsAcross(
      principal,
      (scope, read) =>
        executeQuery(principal, { ...scope, requestId }, read, { name: 'searchPalette' }),
      { q, limit: HITS_PER_KIND },
    );
    return { found, words: foundWords(q, found, await getTranslations('paletteFound')) };
  });
}
