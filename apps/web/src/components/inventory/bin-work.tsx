'use client';

import { Button } from '@shakti/ui';
import { DoneIcon, ICON_SIZE } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type Ref } from 'react';

// The parts of work done at the shelf, one item at a time with a phone in one hand: picking a
// dispatch and counting stock.

/** How far the work has come, for the eye: the words beside it say the same. */
export function WorkProgress({ done, all }: { done: number; all: number }) {
  return (
    <div aria-hidden className="bg-surface-3 h-2 overflow-hidden rounded-full">
      <div
        className="bg-accent h-full rounded-full"
        style={{ width: `${((done / Math.max(1, all)) * 100).toFixed(1)}%` }}
      />
    </div>
  );
}

/** The item in hand, its bin in large letters. The keyboard comes to the card with each new item. */
export function WorkCard({
  ref,
  bin,
  name,
  about,
  children,
}: {
  ref: Ref<HTMLElement>;
  bin: string | undefined;
  name: string;
  /** Its code and what to do with it. */
  about: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('inventory.shelf');
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={name}
      className="border-border flex flex-col gap-4 rounded-xl border p-4"
    >
      {/* With large text the bin stands above the name, which then has the card's whole width. */}
      <div className="flex flex-wrap items-center gap-4">
        <span className="bg-accent-soft text-accent-text flex min-h-18 max-w-28 min-w-18 shrink-0 flex-col items-center justify-center rounded-lg px-2 text-center">
          <span className="text-body-dense">{t('bin')}</span>
          <span className="text-h2 break-all">{bin ?? t('noBin')}</span>
        </span>
        <div className="flex min-w-0 flex-1 basis-32 flex-col">
          <h2 className="text-h3 break-words">{name}</h2>
          {about}
        </div>
      </div>
      {children}
    </section>
  );
}

/** An item in the lists under the card. */
export interface WorkLine {
  id: string;
  bin: string | undefined;
  name: string;
  /** What is to be done with it, or what was. */
  detail: ReactNode;
}

/** This many lines stand open; the rest are a press away. */
const LINES_SHOWN = 6;

/** Items still to come, each of which can be taken first, or items that are done. */
export function WorkLines({
  title,
  count,
  lines,
  onChoose,
  actionOf,
  children,
}: {
  title: string;
  /** How many there are, beside the title. */
  count?: number;
  lines: readonly WorkLine[];
  /** Takes the line next, by pressing anywhere on it. */
  onChoose?: (id: string) => void;
  /** The one button of a line that is done, as Change. */
  actionOf?: (line: WorkLine) => ReactNode;
  /** What stands under the lines. */
  children?: ReactNode;
}) {
  const t = useTranslations('inventory.shelf');
  const [all, setAll] = useState(false);
  if (lines.length === 0 && children === undefined) return null;
  const look = 'flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left';
  return (
    <Section title={title} {...(count === undefined ? {} : { note: String(count) })}>
      {lines.length === 0 ? null : (
        <ul className="flex flex-col" aria-label={title}>
          {(all ? lines : lines.slice(0, LINES_SHOWN)).map((line) => {
            const words = (
              <>
                {/* What is picked has left its bin. */}
                {line.bin === undefined ? null : (
                  <span className="bg-surface-2 max-w-24 min-w-11 shrink-0 rounded-md px-2 py-2 text-center font-semibold break-all">
                    <span className="sr-only">{t('bin')} </span>
                    {line.bin}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold break-words">{line.name}</span>
                  <span className="text-text-muted">{line.detail}</span>
                </span>
              </>
            );
            return (
              <li key={line.id} className="border-border flex items-center gap-3 border-b">
                {onChoose === undefined ? (
                  <span className={look}>
                    {words}
                    {actionOf === undefined ? (
                      <DoneIcon
                        aria-hidden
                        className={`${ICON_SIZE.inline} text-success shrink-0`}
                      />
                    ) : null}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`${look} hover:bg-surface-2`}
                    onClick={() => {
                      onChoose(line.id);
                    }}
                  >
                    {words}
                  </button>
                )}
                {actionOf?.(line)}
              </li>
            );
          })}
        </ul>
      )}
      {all || lines.length <= LINES_SHOWN ? null : (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setAll(true);
            }}
          >
            {t('showAll', { count: lines.length })}
          </Button>
        </div>
      )}
      {children}
    </Section>
  );
}
