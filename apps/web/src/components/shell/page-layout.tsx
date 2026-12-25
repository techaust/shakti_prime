import { cn } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import type { ReactNode, Ref } from 'react';
import { HeaderBack, HeaderTabs, type PageBack } from './page-header-parts';

/** Content widths (docs/08-design-system.md §5): forms 720 px, detail pages 1200 px, grids and boards full. */
const WIDTHS = {
  form: 'max-w-form',
  detail: 'max-w-detail',
  full: 'max-w-none',
} as const;

export type PageWidth = keyof typeof WIDTHS;

export interface PageProps {
  title: ReactNode;
  description?: ReactNode;
  /** Where the person came from, by its name. */
  back?: PageBack | undefined;
  /** The state beside the title: a `StatusBadge`. */
  badge?: ReactNode;
  /** The page's one main button. */
  primary?: ReactNode;
  /** The one button beside it. */
  secondary?: ReactNode;
  /** The rest of what the page does (`PageMore`); the serious ones stand last and open a question. */
  more?: ReactNode;
  /** The page's own views (`PageTabs`), in place of the tabs of its menu entry. */
  tabs?: ReactNode;
  /**
   * Buttons as pages drew them before the header had places for them. It goes when the last page
   * has moved its own (`page-actions.test.ts` holds which are left).
   */
  actions?: ReactNode;
  width?: PageWidth;
  className?: string;
  children: ReactNode;
}

/** What `FormPage` adds to the header; no page hands it over itself. */
export interface FormHeader {
  /** How many changes are not saved, in words; null with none. */
  count: ReactNode;
  /** The same, unseen: it keeps the count's place, so that the first letter typed moves no box. */
  noCount: ReactNode;
  /** A short line under the buttons; over them on a phone. */
  note?: ReactNode;
  /** What Save could not do, at the buttons on every screen. */
  failure: ReactNode;
  headerRef: Ref<HTMLDivElement>;
  barRef: Ref<HTMLDivElement>;
}

/** Whether a place of the header has something to draw: `may && <Button/>` can be `false`. */
const drawn = (node: ReactNode) => node != null && typeof node !== 'boolean' && node !== '';

/**
 * The page's header and its body. A page of the server draws `Page`, which puts this inside
 * `DrawnFor`; a client screen that draws its own header uses this one, and `FormPage` too, and the
 * page that opens the screen stands `DrawnFor` round it (`drawn-for.test.ts` finds one that does not). How the bar of its buttons and a
 * form's header look is in `globals.css`, so that no page carries it as a script.
 */
export function PageLayout({
  title,
  description,
  back,
  badge,
  primary,
  secondary,
  more,
  tabs,
  form,
  actions,
  width = 'full',
  className,
  children,
}: PageProps & { form?: FormHeader }) {
  const hasBar = drawn(primary) || drawn(secondary);
  const row = (
    <div data-action-row>
      {drawn(secondary) ? <ActionPlace>{secondary}</ActionPlace> : null}
      {drawn(primary) ? <ActionPlace>{primary}</ActionPlace> : null}
      {drawn(more) ? <div className="flex shrink-0 items-center">{more}</div> : null}
    </div>
  );
  return (
    <div
      data-form-page={form ? '' : undefined}
      data-bar-page={hasBar && !form ? '' : undefined}
      className={cn('mx-auto flex w-full flex-col gap-5', WIDTHS[width], className)}
    >
      <div
        ref={form?.headerRef}
        // In sight on a long form, over the boxes that pass under it.
        data-form-head={form ? '' : undefined}
        className="flex flex-col gap-1"
      >
        <HeaderBack back={back} />
        <div
          className={cn(
            'flex flex-wrap items-start justify-between gap-x-4 gap-y-3',
            // More alone stands beside the title, however long the line under it is.
            !hasBar && !drawn(actions) && 'flex-nowrap',
          )}
        >
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
            <div className="flex flex-wrap items-start gap-x-2.5">
              <div className="page-title">
                <h1 className="text-h1 min-w-0 tracking-[-0.018em] break-words">{title}</h1>
                {badge}
              </div>
              {form ? (
                // Beside the title, and under it only with very large text: its empty place is a gap there.
                <span role="status" className="flex h-8 shrink-0 items-center max-md:hidden">
                  {form.count ?? form.noCount}
                </span>
              ) : null}
            </div>
            {drawn(description) ? (
              <p className="text-text-muted max-w-form">{keepDates(description)}</p>
            ) : null}
          </div>
          {drawn(actions) ? (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          ) : null}
          {hasBar ? (
            <div ref={form?.barRef} data-action-bar={form ? 'form' : ''}>
              {form ? (
                <>
                  <span role="status" className="md:hidden">
                    {form.count}
                  </span>
                  {drawn(form.note) ? (
                    <p className="text-text-muted text-body-dense">{form.note}</p>
                  ) : null}
                  {form.failure}
                  {row}
                </>
              ) : (
                row
              )}
            </div>
          ) : (
            more
          )}
        </div>
      </div>
      {tabs ?? <HeaderTabs />}
      {children}
    </div>
  );
}

/** One button's place: as wide as its words, and on a phone sharing the whole bar (`globals.css`). */
function ActionPlace({ children }: { children: ReactNode }) {
  return <div data-action>{children}</div>;
}
