'use client';

import { Button, toast, type ButtonProps } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question, type QuestionProps } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { answerLost } from '../screens/settle';
import { useCommand, type CommandFailure } from '../screens/use-command';

type Words = Pick<QuestionProps, 'title' | 'detail' | 'confirmLabel' | 'serious'>;

/** One act of the screens for what runs by itself, with the question that stands before it. */
export interface Ask<T, I> extends Words {
  /** The way out: "Not now", unless the screen has better words. */
  keepLabel?: ReactNode;
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  input: I;
  /** Said once it is done; nothing when `onDone` shows it instead. */
  done?: string | ((data: T) => string);
  onDone?: ((data: T) => void) | undefined;
  /** Not done; the question stays open and says why. */
  onFailed?: (() => void) | undefined;
}

/** A failure as one sentence with its reference, for a question that stays open. */
export function useFailureText(failure: CommandFailure | undefined): string | undefined {
  const app = useTranslations('app');
  const words = useErrorWords(failure?.sentence === undefined ? failure?.error : undefined);
  if (failure === undefined) return undefined;
  const { reference } = failure;
  const sentence = failure.sentence ?? words(failure.error, { reference });
  if (sentence === undefined || reference === undefined) return sentence;
  return `${sentence} ${app('reference', { reference })}`;
}

/**
 * The question before an act (docs/08-design-system.md §6): it runs the command, says that it is
 * done and has the page read again. Refused, it stays open with the reason, so a stop that failed
 * never looks like one that worked. Each opening has an idempotency key of its own, and a double
 * press of one opening acts once.
 */
export function AskQuestion<T, I>({
  open,
  onOpenChange,
  keepLabel,
  action,
  input,
  done,
  onDone,
  onFailed,
  returnFocusTo,
  ...words
}: Ask<T, I> & Pick<QuestionProps, 'open' | 'onOpenChange' | 'returnFocusTo'>) {
  const common = useTranslations('common');
  const router = useRouter();
  const [opening, setOpening] = useState(0);
  const { run, pending, failure } = useCommand<T, I>(action, String(opening));
  const error = useFailureText(failure);
  return (
    <Question
      {...words}
      open={open}
      onOpenChange={(next) => {
        if (!next) setOpening((n) => n + 1);
        onOpenChange(next);
      }}
      keepLabel={keepLabel ?? common('notNow')}
      failed={common('openFailed')}
      pending={pending}
      error={error}
      {...(returnFocusTo === undefined ? {} : { returnFocusTo })}
      onConfirm={() => {
        run(
          input,
          (data) => {
            setOpening((n) => n + 1);
            onOpenChange(false);
            if (done !== undefined) toast.success(typeof done === 'string' ? done : done(data));
            onDone?.(data);
            router.refresh();
          },
          {
            // One whose answer never came leaves the page as it is: it could not be read either.
            onFailed: (lost) => {
              if (!answerLost(lost)) onFailed?.();
            },
          },
        );
      }}
    />
  );
}

/** A button that asks first. */
export function AskButton<T, I>({
  children,
  label,
  size,
  variant = 'secondary',
  className,
  ...ask
}: Ask<T, I> & {
  children: ReactNode;
  /** The button's whole name where several stand on one page; it holds the words on it. */
  label?: string;
} & Pick<ButtonProps, 'size' | 'variant' | 'className'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={className}
        aria-label={label}
        onClick={() => {
          setOpen(true);
        }}
      >
        {children}
      </Button>
      <AskQuestion {...ask} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** How `AskMore` opens the question of one of its acts. */
export type AskedBy = Pick<QuestionProps, 'open' | 'onOpenChange' | 'returnFocusTo'>;

/**
 * What More offers: a page to open, or an act, which hands over its question. A question with a
 * part of its own to fetch names it in `fetched`; the act then waits for it, and with no signal
 * the page stays and says so.
 */
export type AskItem = Pick<MoreItem, 'id' | 'label' | 'icon' | 'serious' | 'unavailableBecause'> &
  (
    | { href: string; question?: undefined; fetched?: undefined }
    | {
        question: (by: AskedBy) => ReactNode;
        fetched?: () => Promise<unknown>;
        href?: undefined;
      }
  );

/** More, for a page's header, a card or a row: each act asks its question, over the closed menu. */
export function AskMore({ label, items }: { label: string; items: readonly AskItem[] }) {
  const shell = useTranslations('shell');
  const common = useTranslations('common');
  const [asking, setAsking] = useState<string>();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <MoreMenu
        label={label}
        buttonRef={button}
        failed={shell('moreFailed')}
        linkAs={Link as NonNullable<Parameters<typeof MoreMenu>[0]['linkAs']>}
        items={items.map((item) => {
          const { id, question, fetched, href, ...shown } = item;
          if (question === undefined) return { ...shown, id, href };
          const ask = () => {
            setAsking(id);
          };
          return {
            ...shown,
            id,
            onSelect: () => {
              if (fetched === undefined) ask();
              else
                fetched().then(ask, () => {
                  toast.error(common('openFailed'));
                });
            },
          };
        })}
      />
      {items.map(({ id, question }) =>
        question === undefined ? null : (
          <Asked
            key={id}
            question={question}
            open={asking === id}
            onOpenChange={(open) => {
              setAsking(open ? id : undefined);
            }}
            // The item that asked has gone with its menu by then.
            returnFocusTo={() => [button.current]}
          />
        ),
      )}
    </>
  );
}

const Asked = ({ question, ...by }: AskedBy & { question: (by: AskedBy) => ReactNode }) =>
  question(by);
