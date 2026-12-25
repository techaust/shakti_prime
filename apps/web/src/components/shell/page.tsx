import { cn } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import type { ReactNode, Ref } from 'react';
import { BarRoom, HeaderBack, HeaderTabs, type PageBack } from './page-header-parts';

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
  headerRef: Ref<HTMLDivElement>;
  barRef: Ref<HTMLDivElement>;
}

/** Whether a place of the header has something to draw: `may && <Button/>` can be `false`. */
const drawn = (node: ReactNode) => node != null && typeof node !== 'boolean' && node !== '';

/**
 * A screen inside the app shell. Its header is the one place for the way back, the title with its
 * state, a line under it, and what the page does: one main action, at most one other, and the rest
 * under More (docs/08-design-system.md §5). On a phone those stand in a bar above the shell's own,
 * in reach of the thumb; a page with More alone keeps it beside the title. The tabs of the menu
 * entry's other screens come by themselves, unless the page has views of its own (`tabs`). A form
 * that is saved as a whole uses `FormPage` instead.
 */
export function Page(props: PageProps) {
  return <PageLayout {...props} />;
}

/** The page's header and its body, for `Page` and `FormPage` alone. */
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
  // Two that do not fit side by side stand under one another, at every width and text size: the other
  // button has the first line to itself, and the main one stands beside More.
  const buttons = (
    <>
      {drawn(secondary) ? <ActionPlace>{secondary}</ActionPlace> : null}
      {drawn(primary) || drawn(more) ? (
        <div className="flex max-w-full min-w-0 items-end gap-2 max-md:has-[[data-action]:not(:empty)]:flex-auto">
          {drawn(primary) ? <ActionPlace>{primary}</ActionPlace> : null}
          {drawn(more) ? <div className="flex shrink-0 items-center">{more}</div> : null}
        </div>
      ) : null}
    </>
  );
  return (
    <div
      data-form-page={form ? '' : undefined}
      // The last line of the page ends above the bar of actions (`globals.css`).
      data-bar-page={hasBar && !form ? '' : undefined}
      className={cn('mx-auto flex w-full flex-col gap-5', WIDTHS[width], className)}
    >
      <div
        ref={form?.headerRef}
        className={cn(
          'flex flex-col gap-1',
          // In sight on a long form, over the boxes that pass under it.
          form &&
            'form-head:bg-surface form-head:border-border form-head:sticky form-head:top-topbar form-head:z-20 form-head:-mx-2 form-head:border-b form-head:px-2 form-head:py-3',
        )}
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
            <div className="flex items-start gap-x-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1 className="text-h1 min-w-0 tracking-[-0.018em] break-words">{title}</h1>
                {badge}
              </div>
              {form ? (
                // Beside the title and never under it, where its empty place would be a gap.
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
            <div
              ref={form?.barRef}
              data-action-bar
              className={cn(
                'foot-bar:bg-surface foot-bar:border-border flex max-w-full min-w-0 shrink-0 flex-wrap gap-2 foot-bar:fixed foot-bar:inset-x-0 foot-bar:bottom-phone-bar foot-bar:z-20 foot-bar:border-t foot-bar:px-4 foot-bar:py-2.5',
                form
                  ? 'items-center foot-bar:flex-col foot-bar:flex-nowrap foot-bar:items-stretch md:flex-col-reverse md:items-end md:gap-1'
                  : 'items-end',
                // A button may be one that this person does not get and draws nothing: More then
                // stands beside the title, never alone in the bar.
                'foot-bar:not-has-[[data-action]:not(:empty)]:static foot-bar:not-has-[[data-action]:not(:empty)]:border-0 foot-bar:not-has-[[data-action]:not(:empty)]:p-0',
              )}
            >
              {form ? (
                <>
                  <span role="status" className="md:hidden">
                    {form.count}
                  </span>
                  {drawn(form.note) ? (
                    <p className="text-text-muted text-body-dense min-w-0 md:max-w-72 md:text-right">
                      {form.note}
                    </p>
                  ) : null}
                  <div className="flex min-w-0 flex-wrap items-end gap-2">{buttons}</div>
                </>
              ) : (
                <>
                  {buttons}
                  <BarRoom />
                </>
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

/**
 * One button's place: as wide as its words, and on a phone sharing the whole bar. Words that are wider
 * than the whole line break inside the button.
 */
function ActionPlace({ children }: { children: ReactNode }) {
  return (
    <div
      data-action
      className="flex max-w-full min-w-0 empty:hidden max-md:flex-auto max-md:[&>*]:h-auto max-md:[&>*]:min-h-control-phone max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1 max-md:[&>*]:px-2 max-md:[&>*]:py-1 max-md:[&>*]:text-center max-md:[&>*]:whitespace-normal"
    >
      {children}
    </div>
  );
}
