import { LOGO_VIEWBOX, MARK_LOWER, MARK_UPPER } from '../brand/logo-paths';

/** The outlines of "Shakti" and "Prime", which the browser fetches once and keeps. */
const WORDS = '/brand/shakti-prime-words.svg';

/**
 * The logo at the top of the public pages: the same drawing as `Logo`, in the same tokens. Its two
 * words come from a file: drawn inline they were 2.5 kB of every first visit's page, sent once as
 * the page and once more as the server's payload, against the page's 6 kB in `js-budget.json`. A
 * part taken by `<use>` keeps the colour it is given here, so it follows light, dark and higher
 * contrast, with scripts off too.
 */
export function FrameLogo({ label, className }: { label: string; className: string }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} role="img" aria-label={label} className={className}>
      <path className="fill-brand" d={MARK_UPPER} />
      <path className="fill-brand-deep" d={MARK_LOWER} />
      <use className="fill-text" href={`${WORDS}#shakti`} />
      <use className="fill-brand" href={`${WORDS}#prime`} />
    </svg>
  );
}
