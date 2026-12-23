'use client';

import { useTranslations } from 'next-intl';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { robotCheckAnswer } from './robot-check-wait';

/** The field the widget fills in the form that holds it, which the server reads. */
const ANSWER_FIELD = 'cf-turnstile-response';

/**
 * When a person sees the check. `when-needed` asks the vendor to draw it only when it needs the
 * person, and keeps no room for it; `always` draws it on every visit and holds its 65 px. If the
 * vendor's widget does not honour the first, the check is seen and the form moves down for it;
 * nothing else changes, since every form waits for the answer either way (`useRobotCheck`).
 * Whoever opens the vendor's account confirms it on the real widget (DEPLOY §1, step 7).
 */
export type RobotCheckLook = 'when-needed' | 'always';
export const ROBOT_CHECK_LOOK: RobotCheckLook = 'when-needed';

interface TurnstileRenderOptions {
  sitekey: string;
  action: string;
  size: 'flexible';
  appearance?: 'interaction-only';
  'error-callback': () => void;
  'expired-callback': () => void;
  'timeout-callback': () => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
      reset: (widgetId: string) => void;
    };
    onTurnstileReady?: (() => void) | undefined;
  }
}

/** What a look asks of the vendor's widget. */
export function appearanceOf(look: RobotCheckLook): Pick<TurnstileRenderOptions, 'appearance'> {
  return look === 'when-needed' ? { appearance: 'interaction-only' } : {};
}

export interface RobotCheck {
  container: RefObject<HTMLDivElement | null>;
  /** The check has taken so long that it may be waiting for the person. */
  slow: boolean;
  /**
   * Waits for the answer and puts it in the form that is on its way. False when the person has
   * left the page meanwhile: the form must then not be sent.
   */
  answered: (form: FormData) => Promise<boolean>;
}

/** The robot check of one form: `answered()` before its action, and `TurnstileWidget` in it. */
export function useRobotCheck(): RobotCheck {
  const container = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(false);
  const answered = useCallback(async (form: FormData) => {
    const answer = await robotCheckAnswer(
      () =>
        container.current?.querySelector<HTMLInputElement>(`input[name="${ANSWER_FIELD}"]`)?.value,
      () => {
        setSlow(true);
      },
    );
    if (container.current === null) return false;
    setSlow(false);
    if (answer === undefined) form.delete(ANSWER_FIELD);
    else form.set(ANSWER_FIELD, answer);
    return true;
  }, []);
  return { container, slow, answered };
}

/**
 * The bot-check widget, rendered by hand: a token is accepted once by Cloudflare, so after a
 * failed attempt (`attempt` changes), an error, an expiry or a timeout the widget is reset for a
 * fresh one, and it survives a client-side navigation back to the screen. `action` names the
 * form, and the server refuses an answer given for another form (AUDIT M37). It fits a 320 px
 * screen (AUDIT L35). `nonce` lets the script run under the page's Content-Security-Policy.
 */
export function TurnstileWidget({
  check,
  siteKey,
  action,
  attempt,
  nonce,
  look = ROBOT_CHECK_LOOK,
}: {
  check: RobotCheck;
  siteKey: string;
  action: string;
  attempt: unknown;
  nonce: string;
  look?: RobotCheckLook;
}) {
  const t = useTranslations('auth.check');
  const { container, slow } = check;
  const widgetId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const reset = () => {
      if (widgetId.current !== undefined) window.turnstile?.reset(widgetId.current);
    };
    const render = () => {
      if (container.current === null || widgetId.current !== undefined) return;
      widgetId.current = window.turnstile?.render(container.current, {
        sitekey: siteKey,
        action,
        size: 'flexible',
        ...appearanceOf(look),
        'error-callback': reset,
        'expired-callback': reset,
        'timeout-callback': reset,
      });
    };
    if (window.turnstile) render();
    else window.onTurnstileReady = render;
    return () => {
      if (window.onTurnstileReady === render) window.onTurnstileReady = undefined;
    };
  }, [siteKey, action, look, container]);
  useEffect(() => {
    if (widgetId.current !== undefined) window.turnstile?.reset(widgetId.current);
  }, [attempt]);
  return (
    // Empty, it takes no room: its margins give back the form's second gap around it.
    <div className="-my-2 flex flex-col">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileReady&render=explicit"
        strategy="afterInteractive"
        nonce={nonce}
      />
      {/* data-dynamic: the widget changes from visit to visit, so screenshots mask it. */}
      <div
        ref={container}
        data-dynamic
        className={`w-full max-w-full ${look === 'always' ? 'min-h-[65px]' : ''}`}
      />
      <p role="status" className="text-text-muted text-body-dense text-pretty">
        {slow ? t('slow') : null}
      </p>
    </div>
  );
}
