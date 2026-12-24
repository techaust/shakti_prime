import { describe, expect, it } from 'vitest';
import {
  sunUses,
  tailwindSizes,
  tokenBypasses,
  tokenNames,
  unknownTokenClasses,
} from './class-rules';

describe('tokenBypasses', () => {
  it('finds bracketed colours, type sizes, weights, radii and spaces', () => {
    expect(
      tokenBypasses(
        'bg-[#fff] text-[13px] font-[510] leading-[18px] rounded-[5px] p-[7px] -mt-[2px] max-md:w-[300px] gap-x-[3px] min-h-[65px] backdrop-blur-[2px]',
      ),
    ).toEqual([
      'bg-[#fff]',
      'text-[13px]',
      'font-[510]',
      'leading-[18px]',
      'rounded-[5px]',
      'p-[7px]',
      '-mt-[2px]',
      'w-[300px]',
      'gap-x-[3px]',
      'min-h-[65px]',
      'backdrop-blur-[2px]',
    ]);
  });

  it('finds the weights docs/08-design-system.md §3 does not use', () => {
    expect(tokenBypasses('font-bold font-light font-medium font-semibold font-normal')).toEqual([
      'font-bold',
      'font-light',
    ]);
  });

  it('leaves token utilities, state variants and layout templates alone', () => {
    expect(
      tokenBypasses(
        'text-h1 font-medium rounded-md p-3 h-control data-[state=open]:animate-dialog-in has-[:checked]:bg-surface grid-cols-[minmax(0,2fr)_auto] [&_svg]:size-4 aria-[current=page]:text-text',
      ),
    ).toEqual([]);
  });

  it('reads classes in quotes, template strings and after a variant', () => {
    expect(tokenBypasses(`className="w-[1px]" 'h-[2px]' \`top-[3px]\` hover:m-[4px]`)).toEqual([
      'w-[1px]',
      'h-[2px]',
      'top-[3px]',
      'm-[4px]',
    ]);
  });
});

describe('unknownTokenClasses', () => {
  const tokens = tokenNames(`@theme inline {
    --color-surface: var(--surface);
    --color-surface-2: var(--surface-2);
    --color-text-muted: var(--text-muted);
    --color-accent: var(--accent);
    --text-h3: var(--font-h3-size);
    --text-h3--line-height: var(--font-h3-line);
  }`);
  const found = (source: string) => unknownTokenClasses(source, tokens);

  it('reads the colours and the type sizes the theme makes', () => {
    expect([...tokens.colours]).toEqual(['surface', 'surface-2', 'text-muted', 'accent']);
    expect([...tokens.sizes]).toEqual(['h3']);
  });

  it('finds a colour or a type size no token makes', () => {
    expect(
      found(
        `<p className="bg-surface-muted text-h4"> 'hover:bg-surface-sunken' "border-t-red" "text-subtle bg-red-500/50 text-2xl" "from-accent-3"`,
      ),
    ).toEqual([
      'bg-surface-muted',
      'text-h4',
      'bg-surface-sunken',
      'border-t-red',
      'text-subtle',
      'bg-red-500',
      'text-2xl',
      'from-accent-3',
    ]);
  });

  it('leaves the tokens, layout classes and comments alone', () => {
    expect(
      found(`// a text-style button with bg-nothing
        /* bg-gone */
        "bg-surface bg-surface-2/50 text-text-muted text-h3 text-sm text-left border-t border-b-2 border-dashed divide-y outline-offset-2 outline-none ring-2 bg-transparent max-md:border-accent"`),
    ).toEqual([]);
  });
});

describe('sunUses', () => {
  it('finds the sun as a class, after a variant and as its variable', () => {
    expect(
      sunUses(`className="bg-sun hover:stroke-sun" style={{ background: 'var(--sun)' }}`),
    ).toEqual(['bg-sun', 'stroke-sun', '--sun']);
  });

  it('leaves weekdays and other words alone', () => {
    expect(sunUses(`const days = ['mon', 'sun']; 'text-sunken' 'sun-first'`)).toEqual([]);
  });
});

describe('tailwindSizes', () => {
  it("finds Tailwind's text sizes, after a variant too", () => {
    expect(tailwindSizes(`"text-sm md:text-xs" 'text-2xl' \`text-base\``)).toEqual([
      'text-sm',
      'text-xs',
      'text-2xl',
      'text-base',
    ]);
  });

  it('leaves the roles, the colours and the alignments alone', () => {
    expect(
      tailwindSizes('"text-body text-caption text-h3 text-text-muted text-left text-balance"'),
    ).toEqual([]);
  });
});
