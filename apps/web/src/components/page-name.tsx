'use client';

import { useEffect } from 'react';

/**
 * Keeps the page's name in the tab while the next one is on its way. Next.js draws the name of the
 * page (`generateMetadata`) afresh each time the address changes, a searched or filtered list
 * included, and takes the old one off a moment before the new one is there. In between, the page has
 * no name: a screen reader that asks for it hears nothing, and the router's own announcer reads the
 * heading out though the page is the same.
 */
export function KeepPageName() {
  useEffect(keepPageName, []);
  return null;
}

/** Stands in whenever the page's own name goes, and leaves as soon as there is one again. */
export function keepPageName(): () => void {
  let name = document.title;
  let page = window.location.pathname;
  const standIn = document.createElement('title');
  const look = () => {
    const own = [...document.head.querySelectorAll('title')].some(
      (title) => title !== standIn && title.text !== '',
    );
    if (own) {
      standIn.remove();
      name = document.title;
      page = window.location.pathname;
      return;
    }
    // Another page is known by its heading until its name comes, so that it is announced.
    const heading = document.querySelector('h1')?.textContent ?? '';
    const words = page === window.location.pathname || heading === '' ? name : heading;
    if (standIn.text !== words) standIn.text = words;
    // Behind whatever comes: React puts a new name before the one it finds, and the first counts.
    if (!standIn.isConnected) document.head.append(standIn);
  };
  // Told right after each change and before anything else of the page runs, so the gap is never seen.
  const changes = new MutationObserver(look);
  changes.observe(document.head, { childList: true, subtree: true, characterData: true });
  look();
  return () => {
    changes.disconnect();
    standIn.remove();
  };
}
