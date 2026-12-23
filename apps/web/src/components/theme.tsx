'use client';

import type { Theme } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react';
import { saveContrast, saveTheme } from '../actions/profile';
import { settle } from './screens/settle';
import type { ErrorKey } from '../i18n/types';
import { THEMES } from '../screens/theme-values';
import { FailureMessage } from './screens/failure';
import { useCommand } from './screens/use-command';
import { applyContrast, rememberOnThisDevice, showsHighContrast } from './theme-sync';

/**
 * The theme choice behind the switch on the profile screen and the profile menu: the screen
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
  const errors = useTranslations('errors');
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
      const known: ErrorKey = errors.has(result.error) ? result.error : 'internal';
      setError(known);
      setReference(result.reference);
      onError?.(known, result.reference);
    });
  }

  return { chosen, choose, error, reference };
}

/** System, Light or Dark (docs/08-design-system.md §7). The screen switches at once; the profile keeps it. */
export function ThemeSwitch({ saved }: { saved: Theme }) {
  const t = useTranslations('theme');
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const { chosen, choose, error, reference } = useThemeChoice(saved);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-text-muted mb-2 text-sm">{t('label')}</legend>
      <div className="bg-surface-2 border-border inline-flex self-start rounded-md border p-0.5">
        {THEMES.map((theme) => (
          <label
            key={theme}
            className="text-text-muted has-[:checked]:bg-surface has-[:checked]:text-text has-[:checked]:shadow-1 has-[:focus-visible]:outline-focus inline-flex h-8 cursor-pointer items-center rounded-sm px-3 font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 max-md:h-11"
          >
            <input
              type="radio"
              name="theme"
              value={theme}
              checked={chosen === theme}
              onChange={() => {
                choose(theme);
              }}
              className="sr-only"
            />
            {t(theme)}
          </label>
        ))}
      </div>
      {error !== undefined && (
        <p role="alert" className="text-danger text-sm">
          {errors(error)}
          {reference !== undefined && ` ${app('reference', { reference })}`}
        </p>
      )}
    </fieldset>
  );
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
  const errors = useTranslations('errors');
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
    const key = save.failure.error as ErrorKey;
    onError?.(errors.has(key) ? key : 'internal', save.failure.reference);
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

/** The stronger contrast as a switch on the profile screen. */
export function ContrastSwitch({ saved }: { saved: boolean }) {
  const t = useTranslations('theme');
  const { high, choose, pending, failure } = useContrastChoice(saved);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="high-contrast" className="font-medium">
            {t('highContrast')}
          </label>
          <p id="high-contrast-hint" className="text-text-muted text-sm">
            {t('highContrastHint')}
          </p>
        </div>
        <button
          id="high-contrast"
          type="button"
          role="switch"
          aria-checked={high}
          aria-describedby="high-contrast-hint"
          aria-busy={pending}
          onClick={() => {
            choose(!high);
          }}
          className="bg-surface-3 border-border-strong aria-checked:bg-accent aria-checked:border-accent focus-visible:outline-focus relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-(--motion-fast) ease-out before:absolute before:-inset-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden
            className={`bg-surface border-border-strong shadow-1 inline-block size-5 rounded-full border transition-transform duration-(--motion-fast) ease-out ${high ? 'translate-x-5' : 'translate-x-0.5'}`}
          />
        </button>
      </div>
      <FailureMessage failure={failure} />
    </div>
  );
}
