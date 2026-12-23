// The figures a paper prints, read from its words as a person reads them. The figures of the papers
// as they stood before they took one style are kept in `figures-before.json`, and `figures.test.ts`
// and the PDF journey hold today's papers to them: a paper may say more, never something else.

export interface PaperFigures {
  /** Each line of the paper's table: its figures, in the order of their digits. */
  lines: string[];
  /** The totals, from the value before GST to the total. */
  totals: string[];
  /** The total in words, where the paper has it. */
  words: string[];
  /** Every amount, rate, quantity and date of the page, sorted, as often as it is printed, one space apart. */
  all: string;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Markup as the words it prints, with single spaces. */
export function wordsOf(markup: string): string {
  return markup
    .replace(/<style>[\s\S]*?<\/style>/g, ' ')
    .replace(/<title>[\s\S]*?<\/title>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** The dates, amounts, rates and quantities in a run of words; a code's or a number's digits are none. */
export function figuresIn(words: string): string[] {
  return (
    words.match(
      /(?<![\w/.,-])(?:\d{2}-\d{2}-\d{4}|-?₹?\d(?:[\d,]*\d)?(?:\.\d+)?%?)(?![\w/%]|[-.,]\w)/g,
    ) ?? []
  );
}

const cells = (row: string, tag: string) =>
  [
    ...row.matchAll(
      new RegExp(`<${tag}[^>]*class="[^"]*\\bnum\\b[^"]*"[^>]*>([\\s\\S]*?)</${tag}>`, 'g'),
    ),
  ]
    .map((cell) => wordsOf(cell[1] ?? ''))
    .filter((text) => text !== '');

const rowsOf = (page: string, table: string) =>
  [
    ...page.matchAll(
      new RegExp(`<table class="${table}[^"]*">([\\s\\S]*?)(?:</table>|<tr class="ending")`, 'g'),
    ),
  ].flatMap((found) =>
    [...(found[1] ?? '').matchAll(/<tr(?![^>]*\bpart\b)[^>]*>([\s\S]*?)<\/tr>/g)].map(
      (r) => r[1] ?? '',
    ),
  );

export function figuresOf(page: string): PaperFigures {
  const words = wordsOf(page);
  return {
    lines: rowsOf(page, 'lines')
      .map((row) => cells(row, 'td'))
      .filter((row) => row.length > 0)
      .map((row) => [...row].sort().join(' | ')),
    totals: rowsOf(page, 'totals').map((row) => cells(row, 'td').join(' | ')),
    words: words.match(/Rupees [A-Za-z ]+? only/g) ?? [],
    all: figuresIn(words).sort().join(' '),
  };
}
