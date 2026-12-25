'use client';

import { useEffect, useRef, type ComponentProps } from 'react';
import { FailureMessage } from './failure';

/**
 * Why a form was refused, brought into sight on each failed try: the button pressed may stand in a
 * bar at the foot of the screen while the sentence is under the last box. It is read out as every
 * `FailureMessage` is, and one whose words come a moment later is brought into sight then.
 */
export function FormFailure({ failure }: ComponentProps<typeof FailureMessage>) {
  const box = useRef<HTMLDivElement>(null);
  const attempt = failure?.attempt;
  useEffect(() => {
    const here = box.current;
    if (attempt === undefined || here === null) return undefined;
    const show = () => {
      if (here.textContent === '') return false;
      // To the middle: a bar at the foot of the screen covers what is brought to the nearest edge.
      here.scrollIntoView({ block: 'center' });
      return true;
    };
    if (show()) return undefined;
    const words = new MutationObserver(() => {
      if (show()) words.disconnect();
    });
    words.observe(here, { childList: true, subtree: true });
    return () => {
      words.disconnect();
    };
  }, [attempt]);
  return (
    <div ref={box} className="empty:hidden">
      <FailureMessage failure={failure} />
    </div>
  );
}
