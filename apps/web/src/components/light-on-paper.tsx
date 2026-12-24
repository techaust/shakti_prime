import { aliases, colors, shadows } from '@shakti/tokens';

/** The light theme's tokens as declarations, for a rule that holds in print alone. */
const LIGHT_TOKENS = [
  ...Object.entries(colors).map(([name, value]) => `--${name}: ${value.light};`),
  ...Object.entries(shadows).map(([name, value]) => `--${name}: ${value.light};`),
  // A var() resolves where it is declared, so the aliases are declared again beside them.
  ...Object.entries(aliases).map(([name, target]) => `--${name}: var(--${target});`),
  // The theme script writes the scheme into the root's own style, which no selector wins against. In
  // a dark one the browser paints the paper's margins, and any control of its own, dark.
  'color-scheme: light !important;',
].join(' ');

// Named four times over, the root wins against the device's theme, a chosen one and high contrast.
const PAPER_CSS = `@media print { :root:root:root:root { ${LIGHT_TOKENS} } }`;

/**
 * Prints the page it stands on in the light theme, whatever theme the screen is in
 * (docs/08-design-system.md §1, "printed outputs are always light"): the text is dark, and so is
 * readable on white paper, and a ground that the browser is told to print is light. For the public
 * pages that are printed, the privacy notice and the backup codes, and for what prints as a sheet
 * (`agents/print-sheet.tsx`); server text, no script.
 */
export function LightOnPaper() {
  return <style>{PAPER_CSS}</style>;
}
