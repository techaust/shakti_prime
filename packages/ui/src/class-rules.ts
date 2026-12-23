/**
 * The Tailwind classes that step around the design tokens (docs/08-design-system.md §2 to §4, AGENTS.md §11):
 * an arbitrary value in brackets for a colour, a font weight or size, a line height, a radius, a
 * blur or a space (padding, margin, gap, width, height, position), and a weight outside the three
 * of docs/08-design-system.md §3. The source-rule tests of this package and of the web app run it over their
 * own files, each with its short list of named exceptions.
 */

/** Utility families whose value is a colour, a type size or weight, a radius, a blur or a space. */
const FAMILIES = [
  // colours, and the text size, which shares `text-`
  'bg',
  'text',
  'border(?:-[trblxyse])?',
  'ring(?:-offset)?',
  'outline',
  'fill',
  'stroke',
  'from',
  'via',
  'to',
  'decoration',
  'caret',
  'accent',
  'divide(?:-[xy])?',
  'shadow',
  'placeholder',
  // type
  'font',
  'leading',
  // radius and blur
  'rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?',
  'blur',
  'backdrop-blur',
  // space and size
  'p[trblxyse]?',
  'm[trblxyse]?',
  'gap(?:-[xy])?',
  'space-[xy]',
  'w',
  'h',
  'size',
  'min-w',
  'min-h',
  'max-w',
  'max-h',
  'inset(?:-[xy])?',
  'top',
  'right',
  'bottom',
  'left',
  'start',
  'end',
  'translate-[xy]',
  'basis',
  'indent',
  'scroll-[mp][trblxyse]?',
];

/**
 * One class: at the start, after a space, a quote or a variant's colon, an optional minus, a
 * family, then a bracketed value. `grid-cols-[…]` or `data-[state=open]:` are not in a family.
 */
const ARBITRARY = new RegExp(`(?<=^|[\\s"'\`:])-?(?:${FAMILIES.join('|')})-\\[[^\\]\\s]+\\]`, 'g');

/** Tailwind's weights that docs/08-design-system.md §3 does not use; the tokens clear them from the theme. */
const OFF_SCALE_WEIGHT = /(?<=^|[\s"'`:])font-(?:thin|extralight|light|bold|extrabold|black)\b/g;

/** Every class in `source` that bypasses the tokens, in the order they appear. */
export function tokenBypasses(source: string): string[] {
  return [...(source.match(ARBITRARY) ?? []), ...(source.match(OFF_SCALE_WEIGHT) ?? [])];
}

/** The colours and type sizes a class may name: what the generated theme makes. */
export interface TokenNames {
  colours: ReadonlySet<string>;
  sizes: ReadonlySet<string>;
}

/** The names of the theme's tokens, from the generated `packages/tokens/src/tailwind.css`. */
export function tokenNames(themeCss: string): TokenNames {
  const names = (pattern: RegExp) =>
    new Set([...themeCss.matchAll(pattern)].flatMap((m) => (m[1] === undefined ? [] : [m[1]])));
  return {
    colours: names(/--color-([a-z0-9-]+):/g),
    // `--text-h1--line-height` belongs to the size `h1`.
    sizes: names(/--text-([a-z0-9]+(?:-[a-z0-9]+)*):/g),
  };
}

/** A class of a family that takes a colour, `text-` a type size too: `bg-surface-2`, `text-h3`. */
const NAMED =
  /(?<=^|[\s"'`:])(bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|decoration|caret|accent|divide(?:-[xy])?|placeholder)-(\d?[a-z][a-z0-9-]*)(?:\/\d+)?(?=[\s"'`]|$)/g;

/** What those families take that is neither a colour nor a size of the tokens: layout and style. */
const NOT_A_TOKEN: Readonly<Record<string, RegExp>> = {
  bg: /^(?:transparent|current|inherit|none|cover|contain|center|no-repeat|clip-text)$/,
  // Tailwind's own small steps, beside the type scale.
  text: /^(?:left|center|right|start|end|justify|balance|pretty|wrap|nowrap|ellipsis|clip|current|inherit|transparent|xs|sm|base|lg)$/,
  border:
    /^(?:transparent|current|inherit|none|solid|dashed|dotted|double|collapse|separate|spacing|[trblxyse](?:-\d+)?)$/,
  outline: /^(?:none|hidden|transparent|current|dashed|dotted|offset-\d+)$/,
  ring: /^(?:inset|transparent|current)$/,
  fill: /^(?:none|current)$/,
  stroke: /^(?:none|current)$/,
  divide: /^(?:transparent|dashed|dotted|[xy](?:-\d+|-reverse)?)$/,
  decoration: /^(?:transparent|current|dashed|dotted|wavy|from-font)$/,
  caret: /^(?:transparent|current)$/,
  accent: /^(?:auto|transparent|current)$/,
};

const COMMENTS = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

/**
 * Every colour or type class in `source` whose name no token makes, in the order they appear.
 * Tailwind builds nothing for such a class and says nothing, so the element shows without its colour
 * or size. Comments are left out.
 */
export function unknownTokenClasses(source: string, tokens: TokenNames): string[] {
  return [...source.replace(COMMENTS, '').matchAll(NAMED)].flatMap((m) => {
    const [, family = '', name = ''] = m;
    if (tokens.colours.has(name) || (family === 'text' && tokens.sizes.has(name))) return [];
    // `border-t` and `divide-y` share the rules of their family.
    return NOT_A_TOKEN[family.split('-')[0] ?? '']?.test(name) === true
      ? []
      : [`${family}-${name}`];
  });
}

/** The sun as a class or as its variable; `Sun` in a word, or a weekday, is not it. */
const SUN =
  /(?<=[\s"'`:])(?:bg|text|border(?:-[trblxyse])?|ring|outline|fill|stroke)-sun\b|--sun\b/g;

/**
 * Every use of the sun in `source`. It marks the present hour on the day line and nothing else
 * (docs/08-design-system.md §2.4), so only that part may have one.
 */
export function sunUses(source: string): string[] {
  return [...(source.match(SUN) ?? [])];
}

/** Tailwind's own text sizes; docs/08-design-system.md §3 names the roles used in their place. */
const TAILWIND_SIZE = /(?<=^|[\s"'`:])text-(?:xs|sm|base|lg|xl|[2-9]xl)\b(?!-)/g;

/**
 * Every Tailwind text size in `source`. A role (`text-body`, `text-caption`) carries its line and
 * its phone size with it, and Tailwind's sizes do not, so they are not used.
 */
export function tailwindSizes(source: string): string[] {
  return [...(source.match(TAILWIND_SIZE) ?? [])];
}
