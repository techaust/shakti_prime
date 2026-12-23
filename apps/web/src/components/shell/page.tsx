import { cn } from '@shakti/ui';
import type { ReactNode } from 'react';
import {
  HeaderBack,
  HeaderMore,
  HeaderTabs,
  type PageBack,
  type PageMore,
} from './page-header-parts';

/** Content widths (docs/08-design-system.md §5): forms 720 px, detail pages 1200 px, grids and boards full. */
const WIDTHS = {
  form: 'max-w-form',
  detail: 'max-w-detail',
  full: 'max-w-none',
} as const;

export type PageWidth = keyof typeof WIDTHS;

/**
 * A screen inside the app shell. Its header is the one place for the way back, the title with its
 * state, a line under it, and what the page does: one main action, at most one other, and the rest
 * under More (docs/08-design-system.md §5). On a phone those stand in a bar above the shell's own,
 * in reach of the thumb; a page with More alone keeps it beside the title. The tabs of the menu
 * entry's other screens come by themselves, unless the page has views of its own (`tabs`).
 */
export function Page({
  title,
  description,
  back,
  badge,
  primary,
  secondary,
  more,
  tabs,
  stays = false,
  actions,
  width = 'full',
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Where the person came from, by its name. */
  back?: PageBack;
  /** The state beside the title: a `StatusBadge`, "2 changes not saved". */
  badge?: ReactNode;
  /** The page's one main button. */
  primary?: ReactNode;
  /** The one button beside it. */
  secondary?: ReactNode;
  /** The rest of what the page does; the serious ones stand last and open a question. */
  more?: PageMore;
  /** The page's own views (`PageTabs`), in place of the tabs of its menu entry. */
  tabs?: ReactNode;
  /** The header stays in sight on a long form, with its state and its buttons. */
  stays?: boolean;
  /**
   * Buttons as pages drew them before the header had places for them. It goes when the last page
   * has moved its own (`page-actions.test.ts` holds which are left).
   */
  actions?: ReactNode;
  width?: PageWidth;
  className?: string;
  children: ReactNode;
}) {
  const hasBar = primary !== undefined || secondary !== undefined;
  const hasMore = more !== undefined && more.items.length > 0;
  return (
    <div
      className={cn(
        'mx-auto flex w-full flex-col gap-5',
        // The last line of the page ends above the bar of actions.
        hasBar && 'max-md:pb-18',
        WIDTHS[width],
        className,
      )}
    >
      <div
        className={cn(
          'flex flex-col gap-1',
          stays &&
            'md:bg-surface md:border-border md:sticky md:top-topbar md:z-20 md:border-b md:py-3',
        )}
      >
        <HeaderBack back={back} />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-h1 min-w-0 tracking-[-0.018em] break-words">{title}</h1>
              {badge}
            </div>
            {description === undefined ? null : (
              <p className="text-text-muted max-w-form">{description}</p>
            )}
          </div>
          {actions === undefined ? null : (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
          {hasBar ? (
            <div
              data-action-bar
              className="max-md:bg-surface max-md:border-border flex shrink-0 items-center gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-phone-bar max-md:z-20 max-md:border-t max-md:px-4 max-md:py-2.5"
            >
              {secondary === undefined ? null : <ActionPlace>{secondary}</ActionPlace>}
              {primary === undefined ? null : <ActionPlace>{primary}</ActionPlace>}
              {hasMore ? <HeaderMore more={more} /> : null}
            </div>
          ) : hasMore ? (
            <HeaderMore more={more} />
          ) : null}
        </div>
      </div>
      {tabs ?? <HeaderTabs />}
      {children}
    </div>
  );
}

/** One button's place: as wide as its words, and on a phone an equal part of the bar. */
function ActionPlace({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 max-md:flex-1 max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1 max-md:[&>*]:px-3">
      {children}
    </div>
  );
}
