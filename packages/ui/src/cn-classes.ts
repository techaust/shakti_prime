import { validators, type Config } from 'tailwind-merge';

const {
  isAny,
  isAnyNonArbitrary,
  isArbitraryFamilyName,
  isArbitraryLength,
  isArbitraryShadow,
  isArbitraryValue,
  isArbitraryVariable,
  isArbitraryVariableFamilyName,
  isArbitraryVariableLength,
  isArbitraryVariableShadow,
  isArbitraryVariableWeight,
  isArbitraryWeight,
  isFraction,
  isInteger,
  isNumber,
  isTshirtSize,
} = validators;

/*
 * The kinds of Tailwind class the app uses, for `cn()`. tailwind-merge's own table names all 388
 * kinds and every page would download it; this one names the kinds found in the source of
 * `packages/ui` and `apps/web`, with the token names of `@shakti/tokens/tailwind.css` (without
 * them it would read `text-h3` as a colour, and `cn('text-h3', 'text-text')` would drop the size).
 *
 * Each kind takes the same classes and wins over the same other kinds as in the full table.
 * `cn-classes.test.ts` holds the two equal over every class in the source and fails on a class of a
 * kind missing here: add the kind with its line from tailwind-merge's default configuration.
 */

const any = [isArbitraryVariable, isArbitraryValue] as const;
const space = [
  ...any,
  'px',
  isNumber,
  'sidebar',
  'sidebar-collapsed',
  'topbar',
  'phone-bar',
  'control',
  'control-phone',
  'row',
  'row-compact',
] as const;
const inset = [isFraction, 'full', 'auto', ...space] as const;
const margin = ['auto', ...space] as const;
const viewport = ['dvw', 'dvh', 'lvw', 'lvh', 'svw', 'svh'] as const;
const sizing = [isFraction, 'auto', 'full', ...viewport, 'min', 'max', 'fit', ...space] as const;
const width = [isTshirtSize, 'form', 'detail', 'screen', ...sizing] as const;
const height = ['screen', 'lh', ...sizing] as const;
const length = [isArbitraryVariableLength, isArbitraryLength] as const;
const borderWidth = ['', isNumber, ...length] as const;
const lineStyle = ['solid', 'dashed', 'dotted', 'double', 'hidden', 'none'] as const;
const radius = ['', 'none', 'full', isTshirtSize, ...any] as const;
const overflow = ['auto', 'hidden', 'clip', 'visible', 'scroll'] as const;
const align = ['start', 'end', 'center', 'stretch', 'center-safe', 'end-safe'] as const;
const spread = [...align, 'between', 'around', 'evenly', 'baseline', 'normal'] as const;
const track = [isInteger, 'none', 'subgrid', ...any] as const;
const span = ['auto', { span: ['full', isInteger, ...any] }, isInteger, ...any] as const;
const color = [isAny, ...any] as const;
const numbered = [isNumber, ...any] as const;
const grow = ['', ...numbered] as const;
const blur = ['', 'none', isTshirtSize, ...any] as const;
const shift = [isFraction, 'full', ...space] as const;

type Values = Config<string, string>['classGroups'][string];

/** Kinds whose name is the class's own beginning: `mt` for `mt-4`. */
const named = (kinds: readonly string[], values: Values): Record<string, Values> =>
  Object.fromEntries(kinds.map((kind) => [kind, [{ [kind]: values }]]));

export const classConfig = (): Config<string, string> => ({
  cacheSize: 500,
  theme: {},
  classGroups: {
    // Layout
    ...named(['aspect'], ['auto', 'square', isFraction, ...any, 'video']),
    'break-inside': [{ 'break-inside': ['auto', 'avoid', 'avoid-page', 'avoid-column'] }],
    container: ['container'],
    'container-type': [{ '@container': ['', 'normal', 'size', ...any] }],
    display: [
      'block',
      'inline-block',
      'inline',
      'flex',
      'inline-flex',
      'table',
      'inline-table',
      'table-caption',
      'table-cell',
      'table-column',
      'table-column-group',
      'table-footer-group',
      'table-header-group',
      'table-row-group',
      'table-row',
      'flow-root',
      'grid',
      'inline-grid',
      'contents',
      'list-item',
      'hidden',
    ],
    sr: ['sr-only'],
    'not-sr': ['not-sr-only'],
    'object-fit': [{ object: ['contain', 'cover', 'fill', 'none', 'scale-down'] }],
    ...named(['overflow', 'overflow-x', 'overflow-y'], overflow),
    ...named(['overscroll'], ['auto', 'contain', 'none']),
    position: ['static', 'fixed', 'absolute', 'relative', 'sticky'],
    ...named(['inset', 'inset-x', 'inset-y', 'top', 'right', 'bottom', 'left'], inset),
    visibility: ['visible', 'invisible', 'collapse'],
    ...named(['z'], [isInteger, 'auto', ...any]),
    // Flexbox and grid
    ...named(['basis'], [isFraction, 'full', 'auto', isTshirtSize, 'form', 'detail', ...space]),
    'flex-direction': [{ flex: ['row', 'row-reverse', 'col', 'col-reverse'] }],
    'flex-wrap': [{ flex: ['nowrap', 'wrap', 'wrap-reverse'] }],
    flex: [{ flex: [isNumber, isFraction, 'auto', 'initial', 'none', ...any] }],
    ...named(['grow', 'shrink'], grow),
    ...named(['order'], [isInteger, 'first', 'last', 'none', ...any]),
    ...named(['grid-cols', 'grid-rows'], track),
    'col-start-end': [{ col: span }],
    ...named(['col-start'], [isInteger, 'auto', ...any]),
    'row-start-end': [{ row: span }],
    ...named(['row-start', 'order'], [isInteger, 'auto', 'first', 'last', ...any]),
    content: [{ content: any }],
    ...named(['gap', 'gap-x', 'gap-y'], space),
    'justify-content': [{ justify: spread }],
    ...named(['justify-self'], ['auto', ...align]),
    'align-content': [{ content: spread }],
    'align-items': [{ items: [...align, { baseline: ['', 'last'] }] }],
    ...named(['place-items'], [...align, 'baseline']),
    'align-self': [{ self: ['auto', ...align, { baseline: ['', 'last'] }] }],
    // Space and size
    ...named(
      ['p', 'px', 'py', 'ps', 'pe', 'pt', 'pr', 'pb', 'pl', 'scroll-mt', 'scroll-mb', 'scroll-my'],
      space,
    ),
    ...named(['m', 'mx', 'my', 'ms', 'me', 'mt', 'mr', 'mb', 'ml'], margin),
    ...named(['size'], sizing),
    ...named(['w'], width),
    ...named(['min-w'], [...width, 'none']),
    ...named(['max-w'], [...width, 'none', 'prose', { screen: [isTshirtSize] }]),
    ...named(['h'], height),
    ...named(['min-h', 'max-h'], [...height, 'none']),
    // Type
    'font-size': [
      {
        text: [
          'base',
          'hero',
          'display',
          'figure',
          'h1',
          'h2',
          'question',
          'h3',
          'body',
          'body-dense',
          'body-phone',
          'caption',
          'numeric',
          isTshirtSize,
          ...length,
        ],
      },
    ],
    'font-weight': [
      {
        font: [
          'thin',
          'extralight',
          'light',
          'normal',
          'medium',
          'semibold',
          'bold',
          'extrabold',
          'black',
          isArbitraryVariableWeight,
          isArbitraryWeight,
        ],
      },
    ],
    'font-family': [
      { font: [isArbitraryVariableFamilyName, isArbitraryFamilyName, isAnyNonArbitrary] },
    ],
    'fvn-spacing': ['proportional-nums', 'tabular-nums'],
    ...named(['tracking'], ['tighter', 'tight', 'normal', 'wide', 'wider', 'widest', ...any]),
    ...named(['line-clamp'], [isNumber, 'none', ...any]),
    ...named(['leading'], ['none', 'tight', 'snug', 'normal', 'relaxed', 'loose', ...space]),
    'list-style-type': [{ list: ['disc', 'decimal', 'none', ...any] }],
    'text-alignment': [{ text: ['left', 'center', 'right', 'justify', 'start', 'end'] }],
    'text-color': [{ text: color }],
    'text-decoration': ['underline', 'overline', 'line-through', 'no-underline'],
    ...named(['underline-offset'], [isNumber, 'auto', ...any]),
    'text-transform': ['uppercase', 'lowercase', 'capitalize', 'normal-case'],
    truncate: ['truncate'],
    'text-wrap': [{ text: ['wrap', 'nowrap', 'balance', 'pretty'] }],
    'vertical-align': [
      {
        align: [
          'baseline',
          'top',
          'middle',
          'bottom',
          'text-top',
          'text-bottom',
          'sub',
          'super',
          ...any,
        ],
      },
    ],
    ...named(['whitespace'], ['normal', 'nowrap', 'pre', 'pre-line', 'pre-wrap', 'break-spaces']),
    ...named(['break'], ['normal', 'words', 'all', 'keep']),
    ...named(['wrap'], ['break-word', 'anywhere', 'normal']),
    // Colour, borders and effects
    'bg-color': [{ bg: color }],
    ...named(['rounded', 'rounded-t', 'rounded-r', 'rounded-l', 'rounded-tl'], radius),
    'border-w': [{ border: borderWidth }],
    'border-w-y': [{ 'border-y': borderWidth }],
    'border-w-t': [{ 'border-t': borderWidth }],
    'border-w-r': [{ 'border-r': borderWidth }],
    'border-w-b': [{ 'border-b': borderWidth }],
    'border-w-l': [{ 'border-l': borderWidth }],
    'border-style': [{ border: lineStyle }],
    'border-collapse': [{ border: ['collapse', 'separate'] }],
    'border-color': [{ border: color }],
    ...named(['divide-y'], borderWidth),
    'divide-color': [{ divide: color }],
    'outline-style': [{ outline: lineStyle }],
    ...named(['outline-offset'], numbered),
    'outline-w': [{ outline: borderWidth }],
    'outline-color': [{ outline: color }],
    shadow: [
      {
        shadow: ['', 'inner', 'none', isTshirtSize, isArbitraryVariableShadow, isArbitraryShadow],
      },
    ],
    'shadow-color': [{ shadow: color }],
    'ring-w': [{ ring: borderWidth }],
    'ring-color': [{ ring: color }],
    ...named(['opacity', 'brightness'], numbered),
    ...named(['filter'], ['', 'none', ...any]),
    ...named(['blur', 'backdrop-blur'], blur),
    ...named(['fill', 'stroke'], ['none', ...color]),
    ...named(['accent'], color),
    // Motion and use
    ...named(
      ['transition'],
      ['', 'all', 'colors', 'opacity', 'shadow', 'transform', 'none', ...any],
    ),
    ...named(['duration'], [isNumber, 'initial', ...any]),
    ...named(['ease'], ['linear', 'initial', 'in', 'out', 'in-out', ...any]),
    ...named(['animate'], ['none', 'spin', 'ping', 'pulse', 'bounce', ...any]),
    ...named(['transform'], [...any, '', 'none', 'gpu', 'cpu']),
    'transform-origin': [
      {
        origin: [
          'center',
          'top',
          'bottom',
          'left',
          'right',
          'top-left',
          'top-right',
          'bottom-right',
          'bottom-left',
          ...any,
        ],
      },
    ],
    ...named(['translate', 'translate-x', 'translate-y'], shift),
    ...named(['rotate'], ['none', ...numbered]),
    'table-layout': [{ table: ['auto', 'fixed'] }],
    ...named(['appearance'], ['none', 'auto']),
    ...named(
      ['cursor'],
      [
        'auto',
        'default',
        'pointer',
        'wait',
        'text',
        'move',
        'help',
        'not-allowed',
        'none',
        'grab',
        'grabbing',
        ...any,
      ],
    ),
    ...named(['pointer-events'], ['auto', 'none']),
    ...named(['resize'], ['none', '', 'y', 'x']),
    ...named(['select'], ['none', 'text', 'all', 'auto']),
    ...named(['forced-color-adjust'], ['auto', 'none']),
  },
  /** For each kind, the kinds a later class of it wins over besides its own. */
  conflictingClassGroups: {
    overflow: ['overflow-x', 'overflow-y'],
    inset: ['inset-x', 'inset-y', 'top', 'right', 'bottom', 'left'],
    'inset-x': ['right', 'left'],
    'inset-y': ['top', 'bottom'],
    flex: ['basis', 'grow', 'shrink'],
    gap: ['gap-x', 'gap-y'],
    'place-items': ['align-items'],
    p: ['px', 'py', 'ps', 'pe', 'pt', 'pr', 'pb', 'pl'],
    px: ['ps', 'pe', 'pr', 'pl'],
    py: ['pt', 'pb'],
    m: ['mx', 'my', 'ms', 'me', 'mt', 'mr', 'mb', 'ml'],
    mx: ['ms', 'me', 'mr', 'ml'],
    my: ['mt', 'mb'],
    'scroll-my': ['scroll-mt', 'scroll-mb'],
    size: ['w', 'h'],
    'font-size': ['leading'],
    'line-clamp': ['display', 'overflow'],
    truncate: ['overflow', 'overflow-x', 'overflow-y', 'whitespace'],
    sr: [
      'not-sr',
      'position',
      'size',
      'w',
      'h',
      'p',
      'px',
      'py',
      'ps',
      'pe',
      'pt',
      'pr',
      'pb',
      'pl',
      'm',
      'mx',
      'my',
      'ms',
      'me',
      'mt',
      'mr',
      'mb',
      'ml',
      'overflow',
      'overflow-x',
      'overflow-y',
      'whitespace',
    ],
    'not-sr': ['sr'],
    rounded: ['rounded-t', 'rounded-r', 'rounded-l', 'rounded-tl'],
    'rounded-t': ['rounded-tl'],
    'rounded-l': ['rounded-tl'],
    'border-w': ['border-w-y', 'border-w-t', 'border-w-r', 'border-w-b', 'border-w-l'],
    'border-w-y': ['border-w-t', 'border-w-b'],
    translate: ['translate-x', 'translate-y'],
  },
  conflictingClassGroupModifiers: { 'font-size': ['leading'] },
  orderSensitiveModifiers: [
    '*',
    '**',
    'after',
    'backdrop',
    'before',
    'details-content',
    'file',
    'first-letter',
    'first-line',
    'marker',
    'placeholder',
    'selection',
  ],
});
