import type { Contrast, Theme } from '@shakti/tokens';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

/** The standard themes, then their high-contrast variants for field phones (docs/08-design-system.md §2.1). */
export const PANELS: readonly { theme: Theme; contrast: Contrast }[] = [
  { theme: 'light', contrast: 'standard' },
  { theme: 'dark', contrast: 'standard' },
  { theme: 'light', contrast: 'high' },
  { theme: 'dark', contrast: 'high' },
];

/** What a theme's class and its panel's id end in: `theme-dark-high`, `design-dark-high`. */
export const panelOf = (theme: Theme, contrast: Contrast) =>
  contrast === 'high' ? (`${theme}-high` as const) : theme;

/** The panel's heading, by its name in the catalogue (`design`). */
export const headingOf = (theme: Theme, contrast: Contrast) =>
  contrast === 'standard' ? theme : theme === 'light' ? 'lightHigh' : 'darkHigh';

/** One theme's panel on the pages of the design preview, whatever theme the viewer uses. */
export async function ThemeFrame({
  theme,
  contrast,
  children,
}: {
  theme: Theme;
  contrast: Contrast;
  children: ReactNode;
}) {
  const t = await getTranslations('design');
  const panel = panelOf(theme, contrast);
  return (
    <section
      aria-labelledby={`design-${panel}`}
      className={`theme-${panel} bg-bg text-text border-border flex min-w-0 flex-col gap-8 rounded-xl border p-4 sm:p-6`}
    >
      <h2 id={`design-${panel}`} className="text-h2 tracking-[-0.01em]">
        {t(headingOf(theme, contrast))}
      </h2>
      {children}
    </section>
  );
}
