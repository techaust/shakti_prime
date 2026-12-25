import {
  cloneElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { join } from './join';

/**
 * The views of one page (docs/08-design-system.md §6): links in one row, each to an address of its
 * own, so that the way back, a new window and a shared link all work. On a phone the row slides
 * inside itself, and fades where there is more of it; a browser that can opens it at the current one.
 */
export function PageTabs({
  label,
  children,
}: {
  /** What the row holds, for screen readers: "Views of this order". */
  label: string;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      data-slides
      className="border-border relative overflow-x-auto border-b [scrollbar-width:none]"
    >
      <ul className="flex gap-5">{children}</ul>
    </nav>
  );
}

export interface PageTabProps extends ComponentProps<'a'> {
  /** The view that is open. */
  current?: boolean;
  /** How many the view holds, as the caller writes numbers. */
  count?: ReactNode;
  /** Some of them need this person: the words, "4 need you", read out after the count. */
  urgentText?: string;
  /** Gives the look to the one child, the app's own link. */
  asChild?: boolean;
}

export function PageTab({
  current = false,
  count,
  urgentText,
  asChild = false,
  children,
  ...props
}: PageTabProps) {
  const look: ComponentProps<'a'> = {
    'aria-current': current ? 'page' : undefined,
    className: join(
      'inline-flex items-center gap-1.5 border-b-2 py-2 font-medium whitespace-nowrap',
      'max-md:min-h-control-phone transition-colors duration-(--motion-fast) ease-out',
      // The row clips what leaves it, so the ring stands inside the link.
      'focus-visible:-outline-offset-2',
      current
        ? 'border-accent text-text'
        : 'text-text-muted hover:text-text hover:border-border-strong border-transparent',
    ),
  };
  const words = (text: ReactNode) => (
    <>
      {text}
      {count === undefined ? null : (
        <>
          {' '}
          <span
            className={join(
              'text-caption tabular-nums',
              urgentText === undefined
                ? 'text-text-subtle'
                : 'bg-danger-soft text-danger rounded-full px-1.5 font-semibold',
            )}
          >
            {count}
          </span>
        </>
      )}
      {urgentText === undefined ? null : <span className="sr-only"> {urgentText}</span>}
    </>
  );
  const child =
    asChild && isValidElement(children) ? (children as ReactElement<ComponentProps<'a'>>) : null;
  return (
    <li className={current ? '[scroll-initial-target:nearest]' : undefined}>
      {child === null ? (
        <a {...props} {...look}>
          {words(children)}
        </a>
      ) : (
        cloneElement(child, { ...props, ...look }, words(child.props.children))
      )}
    </li>
  );
}
