'use client';

import type { Theme } from '@shakti/contracts';
import { useTheme } from 'next-themes';
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react';
import { saveContrast, saveTheme } from '../actions/profile';
import { settle } from './screens/settle';
import type { ErrorKey } from '../i18n/types';
import { useCommand } from './screens/use-command';
import { applyContrast, rememberOnThisDevice, showsHighContrast } from './theme-sync';

/**
 * The theme choice of the person's menu: the screen
 * switches at once, the profile keeps it, and a refused save puts the previous choice back and
 * names the reason (a catalogue key under `errors`).
 */
export function useThemeChoice(
  saved: Theme,
  /**
   * Called with the reason, and the support reference of an unexpected failure, when the profile
   * refuses the choice (the profile menu shows a toast).
   */
  onError?: (key: ErrorKey, reference?: string) => void,
): {
  chosen: Theme;
  choose: (theme: Theme) => void;
  error: ErrorKey | undefined;
  reference: string | undefined;
} {
  const { setTheme } = useTheme();
  const [chosen, setChosen] = useState<Theme>(saved);
  const [error, setError] = useState<ErrorKey | undefined>();
  const [reference, setReference] = useState<string | undefined>();
  const [, startTransition] = useTransition();

  function choose(theme: Theme) {
    const before = chosen;
    setChosen(theme);
    setTheme(theme);
    rememberOnThisDevice(theme);
    setError(undefined);
    setReference(undefined);
    // One idempotency key per change: a repeated delivery of this change is kept once, and the
    // next change is a new one.
    const idempotencyKey = crypto.randomUUID();
    startTransition(async () => {
      const result = await settle(() => saveTheme({ theme }, idempotencyKey));
      if (result.ok) return;
      setChosen(before);
      setTheme(before);
      rememberOnThisDevice(before);
      setError(result.error);
      setReference(result.reference);
      onError?.(result.error, result.reference);
    });
  }

  return { chosen, choose, error, reference };
}

/**
 * Before sign-out: the next person at a shared desk starts from the device's own setting, with
 * the standard contrast.
 */
export function useForgetThemeOnThisDevice(): () => void {
  const { setTheme } = useTheme();
  return () => {
    setTheme('system');
    rememberOnThisDevice(undefined);
    applyContrast(false);
  };
}

/**
 * The stronger contrast (docs/08-design-system.md §2.1): darker text and stronger outlines for
 * phones used outdoors. It switches at once and is saved on the person's profile, so it follows
 * them to every device; a refused save puts the previous setting back and says why.
 */
export function useContrastChoice(
  /** What the profile keeps; undefined to start from what the screen shows. */
  saved: boolean | undefined,
  /** As `useThemeChoice`'s: for the person's menu, which shows a toast. */
  onError?: (key: ErrorKey, reference?: string) => void,
) {
  const save = useCommand(saveContrast);
  const [confirmed, setConfirmed] = useState(saved ?? showsHighContrast);
  const [requested, setRequested] = useState<boolean | undefined>();
  const [seenFailure, setSeenFailure] = useState(0);
  const failure = save.failure?.attempt ?? 0;
  // A refused save drops the request, so the switch shows the saved setting again.
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    setRequested(undefined);
  }
  const high = requested ?? confirmed;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    applyContrast(high);
  }, [high]);

  const say = useEffectEvent(() => {
    if (save.failure === undefined) return;
    onError?.(save.failure.error as ErrorKey, save.failure.reference);
  });
  useEffect(() => {
    if (failure > 0) say();
  }, [failure]);

  function choose(next: boolean) {
    if (save.pending) return;
    setRequested(next);
    save.run({ contrast: next ? 'high' : 'standard' }, (result) => {
      setConfirmed(result.contrast === 'high');
      setRequested(undefined);
    });
  }

  return { high, choose, pending: save.pending, failure: save.failure };
}
