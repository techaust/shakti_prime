'use client';

import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon, DoneIcon, ICON_SIZE } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type Ref, type SyntheticEvent } from 'react';
import { ScanSaid, type useScannedCodes } from '../../screens/scan/scan-field';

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
      <div className="flex items-center gap-4">
        <span className="bg-accent-soft text-accent-text flex min-h-18 max-w-28 min-w-18 shrink-0 flex-col items-center justify-center rounded-lg px-2 text-center">
          <span className="text-body-dense">{t('bin')}</span>
          <span className="text-h2 break-all">{bin ?? t('noBin')}</span>
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="text-h3 break-words">{name}</h2>
          {about}
        </div>
      </div>
      {children}
    </section>
  );
}

/** The serial numbers scanned or typed for the item in hand, and the box for the next one. */
export function SerialEntry({
  id,
  codes,
  scan,
  full = false,
  error,
  onRemoved,
  children,
}: {
  id: string;
  codes: readonly string[];
  scan: ReturnType<typeof useScannedCodes>;
  /** Every unit is there, so the box goes. */
  full?: boolean;
  error?: ReactNode;
  /** A code was taken off, and its button with it. */
  onRemoved: (left: string[]) => void;
  /** What stands under the box. */
  children?: ReactNode;
}) {
  const t = useTranslations('inventory.shelf');
  const [typed, setTyped] = useState('');
  const { outcome } = scan;
  const add = (event: SyntheticEvent) => {
    event.preventDefault();
    const code = typed;
    setTyped('');
    void scan.take(code);
  };
  return (
    <>
      {codes.length === 0 ? null : (
        <ul aria-label={t('scanned')} className="border-border border-t">
          {codes.map((code) => (
            <li
              key={code}
              className="border-border flex items-center gap-2 border-b py-1 last:border-b-0"
            >
              <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />
              <span className="min-w-0 flex-1 break-all tabular-nums">{code}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('takeOff', { code })}
                onClick={() => {
                  scan.forget();
                  onRemoved(codes.filter((each) => each !== code));
                }}
              >
                <CloseIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col gap-1.5" noValidate>
        {full ? null : (
          <Field
            id={id}
            label={t('type')}
            error={error}
            actions={
              <Button type="submit" variant="secondary">
                {t('add')}
              </Button>
            }
          >
            <Input
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="done"
            />
          </Field>
        )}
        <p aria-live="polite">
          {outcome === undefined || outcome.kind === 'empty' ? null : (
            <ScanSaid outcome={outcome} />
          )}
        </p>
      </form>
      {children}
    </>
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
