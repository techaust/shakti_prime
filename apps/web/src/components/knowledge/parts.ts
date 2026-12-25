/** The parts of a file's text one read answers (`KNOWLEDGE_TEXT_PARTS`; a test keeps them equal). */
export const PARTS_PER_READ = 20;

/** Where the read starts that holds a part, counted from 1. */
export const readHolding = (part: number): number =>
  Math.floor((part - 1) / PARTS_PER_READ) * PARTS_PER_READ;

/** The id of the form that corrects a recording's words, which the page's own button saves. */
export const CORRECT_FORM = 'correct-words';
