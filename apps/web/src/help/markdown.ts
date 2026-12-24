// The help's Markdown (HP1, docs/03-roadmap-appendix/phase7.md §4): a fixed subset, read into a
// tree of blocks that the help panel turns into React elements and the role guides into printed
// HTML through the escaping builder. Nothing in a help file ever reaches a page as markup: every
// character outside the subset is kept as plain text and named as a problem, which the unit test
// over every help file refuses. Pure, so the panel, the print template and the tests share it.

/** A run of text inside a block: plain, bold (`**…**`) or a link to a screen (`[…](/route)`). */
export type HelpInline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'link'; text: string; href: string };

/** A heading (`#` to `###`), a paragraph, or a list (`- ` items, or `1. ` items). */
export type HelpBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; content: HelpInline[] }
  | { kind: 'paragraph'; content: HelpInline[] }
  | {
      kind: 'list';
      ordered: boolean;
      items: HelpInline[][];
      /** For each item, the marks that all must hold for its reader; left out when no item has any. */
      only?: (readonly string[])[];
    };

/** A help file read: its title (its one `#` heading), the blocks after it, and what fell outside. */
export interface HelpDocument {
  title: string;
  blocks: HelpBlock[];
}

export interface HelpParse {
  document: HelpDocument;
  /** Each line or mark outside the subset, with its line number; empty for a good file. */
  problems: string[];
}

const HEADING = /^(#{1,3}) (\S.*)$/;
const BULLET = /^- (\S.*)$/;
const NUMBERED = /^\d{1,2}\. (\S.*)$/;
/**
 * An item for some readers alone: `- {finance.cost.read} The margin …`, a permission held as widely as
 * `{projects.write:entity}` says, or two marks and a comma.
 */
const ONLY = /^\{([a-z_.]+(?::[a-z]+)?(?:, [a-z_.]+(?::[a-z]+)?)*)\} (\S.*)$/;
/** Marks of Markdown or HTML the subset does not have; in plain text each is a problem. */
const OUTSIDE = /[*_`<>[\]|\\#~{}]/;

/** Plain text of inline runs, for a title or a link's words. */
export function plainText(content: readonly HelpInline[]): string {
  return content.map((run) => run.text).join('');
}

/**
 * The inline runs of one line: `**bold**` and `[words](/route)`, where `isRoute` says whether a
 * link's target is a screen of the menu; a link anywhere else is kept as its words and named.
 */
function inline(
  line: string,
  isRoute: (href: string) => boolean,
  problem: (why: string) => void,
): HelpInline[] {
  const runs: HelpInline[] = [];
  const text = (value: string) => {
    if (value === '') return;
    if (OUTSIDE.test(value)) problem(`a mark outside the help subset in "${value.trim()}"`);
    const last = runs.at(-1);
    if (last?.kind === 'text') last.text += value;
    else runs.push({ kind: 'text', text: value });
  };
  const token = /\*\*([^*]+)\*\*|\[([^\][]+)\]\(([^()\s]+)\)/g;
  let at = 0;
  for (let match = token.exec(line); match !== null; match = token.exec(line)) {
    text(line.slice(at, match.index));
    const [, bold, words, href] = match;
    if (bold !== undefined) {
      if (OUTSIDE.test(bold)) problem(`a mark outside the help subset in "${bold}"`);
      runs.push({ kind: 'bold', text: bold });
    } else if (words !== undefined && href !== undefined) {
      if (OUTSIDE.test(words)) problem(`a mark outside the help subset in "${words}"`);
      if (isRoute(href)) runs.push({ kind: 'link', text: words, href });
      else {
        problem(`a link to "${href}", which is not a screen of the menu`);
        text(words);
      }
    }
    at = match.index + match[0].length;
  }
  text(line.slice(at));
  return runs;
}

/**
 * Reads a help file. The subset: one `#` title first, `##` and `###` headings, paragraphs (lines
 * joined until a blank line), `- ` and `1. ` lists, `**bold**` and links to screens of the menu, and
 * a mark before an item's words for the readers it is for (`helpFor()`).
 * Anything else (an indented line, a deeper heading, a quote, a table, code, HTML) is read as
 * plain text and named in `problems`.
 */
export function parseHelp(source: string, isRoute: (href: string) => boolean): HelpParse {
  const problems: string[] = [];
  const blocks: HelpBlock[] = [];
  let paragraph: string[] = [];
  let paragraphStart = 0;
  let list: { ordered: boolean; items: HelpInline[][]; only: string[][] } | undefined;
  let lineNo = 0;
  const problem = (why: string) => problems.push(`line ${String(lineNo)}: ${why}`);

  const endParagraph = () => {
    if (paragraph.length > 0) {
      // A paragraph's marks are named by the line it starts on.
      const at = lineNo;
      lineNo = paragraphStart;
      blocks.push({ kind: 'paragraph', content: inline(paragraph.join(' '), isRoute, problem) });
      lineNo = at;
    }
    paragraph = [];
  };
  const endList = () => {
    if (list !== undefined) {
      const { only, ...rest } = list;
      const marked = only.some((marks) => marks.length > 0);
      blocks.push({ kind: 'list', ...rest, ...(marked ? { only } : {}) });
    }
    list = undefined;
  };

  for (const raw of source.replaceAll('\r\n', '\n').split('\n')) {
    lineNo += 1;
    if (raw.trim() === '') {
      endParagraph();
      endList();
      continue;
    }
    if (raw !== raw.trim()) problem('a line that starts or ends with a space');
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (heading?.[1] !== undefined && heading[2] !== undefined) {
      endParagraph();
      endList();
      const level = heading[1].length as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, content: inline(heading[2], isRoute, problem) });
    } else if (bullet?.[1] !== undefined || numbered?.[1] !== undefined) {
      endParagraph();
      const ordered = numbered !== null;
      if (list !== undefined && list.ordered !== ordered) endList();
      list ??= { ordered, items: [], only: [] };
      const words = bullet?.[1] ?? numbered?.[1] ?? '';
      const marked = ONLY.exec(words);
      list.items.push(inline(marked?.[2] ?? words, isRoute, problem));
      list.only.push(marked?.[1]?.split(', ') ?? []);
    } else {
      endList();
      // A `+ ` or `* ` list; every other mark is named where it stands.
      if (/^[+*] /.test(line)) problem(`a line outside the help subset: "${line}"`);
      if (paragraph.length === 0) paragraphStart = lineNo;
      paragraph.push(line);
    }
  }
  endParagraph();
  endList();

  const first = blocks[0];
  const titled = first?.kind === 'heading' && first.level === 1;
  if (!titled) problems.push('the file does not start with its one # title');
  if (blocks.filter((b) => b.kind === 'heading' && b.level === 1).length > 1) {
    problems.push('the file has more than one # title');
  }
  if (titled && blocks.length < 2) problems.push('the file has no help under its title');
  return {
    document: {
      title: titled ? plainText(first.content) : '',
      blocks: titled ? blocks.slice(1) : blocks,
    },
    problems,
  };
}

/**
 * The help with only what is for its reader: an item stays when every mark on it holds and every
 * screen it links to is one they may open, a link in a paragraph to any other screen reads as its
 * words, and a list or a heading left with nothing under it goes. The marks go too, so the browser
 * is sent no line about another role and no address of a screen of theirs.
 */
export function helpFor(
  blocks: readonly HelpBlock[],
  holds: (mark: string) => boolean,
  opens: (href: string) => boolean,
): HelpBlock[] {
  const closed = (run: HelpInline) => run.kind === 'link' && !opens(run.href);
  const words = (content: readonly HelpInline[]): HelpInline[] =>
    content.map((run) => (closed(run) ? { kind: 'text', text: run.text } : run));
  const own = blocks.flatMap((block): HelpBlock[] => {
    if (block.kind !== 'list') return [{ ...block, content: words(block.content) }];
    const { only, items, ...list } = block;
    const kept = items.filter((item, i) => (only?.[i] ?? []).every(holds) && !item.some(closed));
    return kept.length === 0 ? [] : [{ ...list, items: kept }];
  });
  // A heading stays while something stands under it before the next one of its level or above.
  return own.filter((block, i) => {
    if (block.kind !== 'heading') return true;
    const next = own.slice(i + 1).find((b) => b.kind !== 'heading' || b.level <= block.level);
    return next !== undefined && next.kind !== 'heading';
  });
}
