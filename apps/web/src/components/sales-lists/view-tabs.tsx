import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';

/** One view of a list: its name, its address and how many it holds. */
export interface ListView {
  id: string;
  name: string;
  href: Route;
  /** Not known when the list could not be read. */
  count?: number | undefined;
  /** For the view of what a person must act on: the words read out after its count. */
  urgentText?: string | undefined;
}

/**
 * The views of a list of quotes or orders with their counts, each at an address of its own
 * (docs/08-design-system.md §6). Plain markup, so the page draws it on the server.
 */
export function ViewTabs({
  label,
  views,
  open,
}: {
  label: string;
  views: readonly ListView[];
  open: string;
}) {
  return (
    <PageTabs label={label}>
      {views.map((view) => (
        <PageTab
          key={view.id}
          current={view.id === open}
          count={view.count === undefined ? undefined : formatCount(view.count)}
          {...(view.urgentText === undefined ? {} : { urgentText: view.urgentText })}
          asChild
        >
          <Link href={view.href}>{view.name}</Link>
        </PageTab>
      ))}
    </PageTabs>
  );
}
