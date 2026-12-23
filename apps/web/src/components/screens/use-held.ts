'use client';

import type { HTMLAttributes } from 'react';
import type { ActionResult } from '../../actions/result';
import type { CommandFailure } from './use-command';

/** How long a press is kept on the page before it is sent. */
export const HOLD_MS = 10_000;

/** One press: what it was for, the key it is sent with, and when the person pressed. */
export interface HeldAction<I> {
  input: I;
  key: string;
  pressedAt: Date;
}

export interface HoldOptions<I, T> {
  /** The action that exists already; the hold sends one key to it once. */
  send: (input: I, idempotencyKey: string) => Promise<ActionResult<T>>;
  onSent: (action: HeldAction<I>, data: T) => void;
  /** The press back, with its input and key; `gone` when the page that held it has been left. */
  onRefused: (action: HeldAction<I>, failure: CommandFailure, page: { gone: boolean }) => void;
}

/** What the page holds and what it can do about it. */
export interface Hold<I> {
  held: HeldAction<I> | null;
  /** Sent, with no answer yet. */
  sending: readonly HeldAction<I>[];
  /** When the held press goes, in the time of `Date.now()`; null while the clock stands still. */
  endsAt: number | null;
  /** `again`: a refused press, whose key an unchanged input keeps. */
  hold: (input: I, again?: HeldAction<I>) => void;
  /** The press back, never sent; null once its sending has begun. */
  undo: () => HeldAction<I> | null;
  /** For the notice: its clock stands still while the pointer or the keyboard is on it. */
  pauseProps: Pick<
    HTMLAttributes<HTMLElement>,
    'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'
  >;
}
