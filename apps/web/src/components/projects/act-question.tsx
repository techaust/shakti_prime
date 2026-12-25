'use client';

import { Button, toast, type ButtonProps } from '@shakti/ui';
import { Question, type QuestionProps } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import type { CommandFailure } from '../screens/use-command';
import { useAct } from './use-act';

type Asked = Pick<
  QuestionProps,
  | 'title'
  | 'detail'
  | 'confirmLabel'
  | 'serious'
  | 'reason'
  | 'field'
  | 'returnFocusTo'
  // What changed since the page was read, said in place of the refusal's own sentence.
  | 'changed'
>;

export interface Act<T, I> extends Asked {
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  /** What the command is given; the reason is empty when none is asked. */
  input: (reason: string) => I;
  /** Said once it is done; what it says may depend on the answer. */
  done: string | ((data: T) => string);
  onDone?: ((data: T) => void) | undefined;
  /** What the question names is still being read, so it is not answered yet. */
  waiting?: boolean;
  onFailed?: (failure: CommandFailure) => void;
}

/**
 * The one question before an act of the project screens (docs/08-design-system.md §6): it says what
 * happens, runs the command, says that it is done and reads the page again. Refused, it stays open
 * with the reason; what was typed stays with it.
 */
export function ActQuestion<T, I>({
  open,
  onOpenChange,
  action,
  input,
  done,
  onDone,
  waiting = false,
  onFailed,
  ...asked
}: Act<T, I> & Pick<QuestionProps, 'open' | 'onOpenChange'>) {
  const t = useTranslations('projects');
  const common = useTranslations('common');
  const router = useRouter();
  const act = useAct<T, I>(action);
  return (
    <Question
      {...asked}
      open={open}
      onOpenChange={onOpenChange}
      keepLabel={t('goBack')}
      pending={act.pending || waiting}
      error={asked.changed !== undefined && act.failure?.asRead ? undefined : act.problem}
      failed={common('openFailed')}
      onConfirm={(reason) => {
        act.run(
          input(reason),
          (data) => {
            onOpenChange(false);
            toast.success(typeof done === 'string' ? done : done(data));
            onDone?.(data);
            router.refresh();
          },
          onFailed,
        );
      }}
    />
  );
}

/** A button that asks `ActQuestion` first. */
export function ActButton<T, I>({
  label,
  children,
  size,
  variant,
  ...act
}: Act<T, I> & {
  /** The button's name where several of them stand on one page; it holds the words on it. */
  label?: string | undefined;
  children: string;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size={size}
        variant={variant}
        aria-label={label}
        onClick={() => {
          setOpen(true);
        }}
      >
        {children}
      </Button>
      <ActQuestion {...act} open={open} onOpenChange={setOpen} />
    </>
  );
}
