import type { ReactNode } from 'react';
import { Band } from './band';

/**
 * A notice inside a page (docs/08-design-system.md §6): something went wrong, something is done, or
 * something is good to know. It stays until the page changes, where a toast goes by itself. The
 * icon and the words say which it is. Plain markup of a module of its own, so that a public page
 * draws it with no script.
 */
export function NoticeBand({
  tone,
  title,
  detail,
  action,
}: {
  tone: 'failed' | 'done' | 'plain';
  title: ReactNode;
  /** What to do next, or what it means. */
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return <Band look={tone} title={title} detail={detail} action={action} />;
}
