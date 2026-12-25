'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './button';
import { Facts } from './facts';
import { ICON_SIZE, NeedsYouIcon } from './icons';
import { join, roomForButtons } from './join';

/** One fact that is not as it was read. */
export interface ChangedFact {
  id: string;
  label: ReactNode;
  /** Both in the page's own form, with its unit; left out for a fact too long to show. */
  values?: { was: ReactNode; now: ReactNode };
}

export interface ChangedFactsProps {
  /** Counts the refusals: with another one the notice is made anew, and is read out again. */
  attempt: number;
  /** That it changed while it was open here. */
  title: ReactNode;
  /** Who changed it and when, and what to do now. */
  detail: ReactNode;
  /** The heads of the two values: "What you read", "Now". */
  wasLabel: ReactNode;
  nowLabel: ReactNode;
  facts: readonly ChangedFact[];
  /** The way to read what is only named here: its button opens the page again. */
  openAgain?: { label: ReactNode; onPress: () => void } | undefined;
}

/**
 * What another person changed between the page and the press (docs/08-design-system.md §6), in a
 * question (`changed` of `Question`) or above the buttons of a form. It takes the focus as it
 * comes, which reads it out whole and once, and keeps a hurried second Enter from agreeing to
 * what nobody has read.
 */
export function ChangedFacts({ attempt, ...props }: ChangedFactsProps) {
  return <Notice key={attempt} {...props} />;
}

function Notice({
  title,
  detail,
  wasLabel,
  nowLabel,
  facts,
  openAgain,
}: Omit<ChangedFactsProps, 'attempt'>) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    box.current?.focus();
    // The browser shows a notice taller than a phone's screen from its middle: it begins at the top.
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div
      ref={box}
      role="group"
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-words`}
      className="bg-accent-soft flex flex-wrap items-start gap-2.5 rounded-xl px-4 py-3.5"
    >
      <NeedsYouIcon
        aria-hidden
        className={join(ICON_SIZE.menu, 'text-accent-text mt-px shrink-0')}
      />
      {/* With large text on a small phone the words go under the icon and keep their width. */}
      <div className="flex min-w-0 grow basis-0 flex-col gap-3 break-words max-md:basis-40">
        <p ref={heading} id={`${id}-title`} className="text-text font-semibold">
          {title}
        </p>
        <div id={`${id}-words`} className="flex flex-col gap-3">
          <p className="text-text-muted">{detail}</p>
          {facts.map(({ id: fact, label, values }) => (
            <div key={fact} className="flex flex-col gap-1">
              <p className="text-text font-medium">{label}</p>
              {values === undefined ? null : (
                <Facts
                  items={[
                    { id: 'was', label: wasLabel, value: values.was },
                    { id: 'now', label: nowLabel, value: values.now },
                  ]}
                />
              )}
            </div>
          ))}
        </div>
        {openAgain === undefined ? null : (
          <div className={join('flex', roomForButtons)}>
            <Button variant="secondary" onClick={openAgain.onPress}>
              {openAgain.label}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
