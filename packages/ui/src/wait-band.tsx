import type { ReactNode } from 'react';
import { Band } from './band';

/**
 * What a record waits for (docs/08-design-system.md §6), at the top of its page: `you` when the
 * person reading can move it on, `others` when it waits for somebody else, `failed` when a step
 * went wrong. It holds the page's one main action, or names who decides (`who`). A screen reader
 * finds it among the places of the page by its title.
 */
export function WaitBand({
  tone,
  title,
  detail,
  who,
  action,
}: {
  tone: 'you' | 'others' | 'failed';
  title: ReactNode;
  detail?: ReactNode;
  /** Who can move it on, when the reader may not: "An Executive decides". */
  who?: ReactNode;
  action?: ReactNode;
}) {
  return <Band region look={tone} title={title} detail={detail} who={who} action={action} />;
}
