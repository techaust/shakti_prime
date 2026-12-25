import { DrawnFor } from './drawn-for';
import { PageLayout, type PageProps } from './page-layout';

export type { PageProps, PageWidth } from './page-layout';

/**
 * A screen inside the app shell. Its header is the one place for the way back, the title with its
 * state, a line under it, and what the page does: one main action, at most one other, and the rest
 * under More (docs/08-design-system.md §5). On a phone those stand in a bar above the shell's own,
 * in reach of the thumb; a page with More alone keeps it beside the title. The tabs of the menu
 * entry's other screens come by themselves, unless the page has views of its own (`tabs`). A form
 * that is saved as a whole uses `FormPage` instead.
 */
export function Page(props: PageProps) {
  return (
    <DrawnFor>
      <PageLayout {...props} />
    </DrawnFor>
  );
}
