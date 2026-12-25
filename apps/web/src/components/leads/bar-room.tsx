'use client';

/** What the page keeps free at its foot for the bar of buttons (`globals.css`). */
const BAR_ROOM = '--page-bar-room';

/** Says how tall the bar around the mark is, for as long as it stands there. */
function watchBar(mark: HTMLSpanElement | null) {
  const bar = mark?.parentElement;
  if (bar == null) return undefined;
  const page = document.documentElement.style;
  const watch = new ResizeObserver(() => {
    page.setProperty(BAR_ROOM, `${String(bar.offsetHeight)}px`);
  });
  watch.observe(bar);
  return () => {
    watch.disconnect();
    page.removeProperty(BAR_ROOM);
  };
}

/**
 * Stands in the bar of buttons at the end of a form, which on a phone is as high as one button or as
 * two under one another, so that the keyboard's place stays in sight above it (WCAG 2.4.11).
 */
export const BarRoom = () => <span ref={watchBar} hidden />;
