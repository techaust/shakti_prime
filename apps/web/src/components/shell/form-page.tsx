'use client';

import { StatusBadge } from '@shakti/ui';
import { FormReady } from '@shakti/ui/form-ready';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type ReactNode } from 'react';
import { PageLayout, type PageProps } from './page';

/** What the page keeps free at its top and its foot for the form's header and its bar (`globals.css`). */
const ROOM = { header: '--page-header-room', bar: '--page-bar-room' } as const;

/**
 * Keeps the box the keyboard is in clear of the header that stays in sight and, on a phone, of the
 * bar at the foot (WCAG 2.4.11). Both are as tall as their words, so they are measured.
 */
function useRoom() {
  const header = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = document.documentElement.style;
    const measure = () => {
      page.setProperty(ROOM.header, `${String(header.current?.offsetHeight ?? 0)}px`);
      page.setProperty(ROOM.bar, `${String(bar.current?.offsetHeight ?? 0)}px`);
    };
    const watch = new ResizeObserver(measure);
    for (const part of [header.current, bar.current]) if (part !== null) watch.observe(part);
    return () => {
      watch.disconnect();
      page.removeProperty(ROOM.header);
      page.removeProperty(ROOM.bar);
    };
  }, []);
  return { header, bar };
}

/**
 * A page that is one form, saved as a whole (docs/08-design-system.md §5): `Page`'s header, which
 * stays in sight while the form scrolls and says how many changes are not saved, with Save and
 * Cancel. On a phone the count and the buttons stand in the bar at the foot. The form asks before it
 * is left with `useLeaveGuard()`, and draws that question among its children.
 */
export function FormPage({
  changes,
  save,
  cancel,
  note,
  width = 'form',
  ...page
}: Omit<PageProps, 'primary' | 'secondary' | 'actions'> & {
  /** How many changes are not saved; none shows no count. */
  changes: number;
  /** The form's Save button. */
  save: ReactNode;
  /** What puts the form back as it was, or leaves it: "Cancel", "Undo changes". */
  cancel?: ReactNode;
  /** A short line at the buttons, such as what Save does: "Goes to an Executive for approval". */
  note?: ReactNode;
}) {
  const t = useTranslations('formPage');
  const room = useRoom();
  const words = <StatusBadge tone="warning">{t('changes', { count: changes })}</StatusBadge>;
  const count = changes > 0 ? words : null;
  const noCount = <span className="invisible">{words}</span>;
  return (
    <>
      <PageLayout
        {...page}
        width={width}
        primary={save}
        secondary={cancel}
        form={{ count, noCount, note, headerRef: room.header, barRef: room.bar }}
      />
      {/* What was typed before the page was ready counts as changes. */}
      <FormReady inside={room.header} />
    </>
  );
}
