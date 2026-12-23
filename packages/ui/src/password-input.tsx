'use client';

import { Eye, EyeOff } from 'lucide-react';
import {
  useCallback,
  useId,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import { useControlProps } from './field-control';

export interface PasswordInputProps extends Omit<ComponentProps<'input'>, 'type'> {
  /** Marks the control wrong; inside a `Field` it follows the field's error by default. */
  invalid?: boolean | undefined;
  /** The toggle's name, from the caller's catalogue ("Show password"); its state is `aria-pressed`. */
  showLabel: string;
  /**
   * For a new password: the line under the box, from the caller's catalogue, for what has been
   * typed so far (its length). Read out politely as it changes and named by the box's description.
   */
  strength?: ((length: number) => ReactNode) | undefined;
  /**
   * The box's classes: `controlClasses` on the signed-in screens, the auth forms' own look on the
   * public ones. Taken whole rather than merged, so the sign-in page loads no class-merging code.
   */
  inputClassName: string;
}

const noSubscription = () => () => undefined;

/**
 * True once the page runs in the browser: the toggle works only with script, so the server's
 * HTML leaves it out (a lighter sign-in page, WEB-1) and it appears with the first render after.
 */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

/** Hands the box to the caller's ref as well as this component's own. */
function forwardTo<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

/**
 * A password box with a Show password toggle (SR1-L3, ASVS 2.1.12): the toggle, drawn once the
 * page runs in the browser, sits inside the box on its right, centred on it, so it never leaves
 * the box's line; pressing it shows the characters and pressing it again hides them. A
 * new-password box can carry a plain strength line (`strength`, ASVS 2.1.8). Every word comes
 * from the caller's catalogue.
 */
export function PasswordInput({
  className,
  inputClassName,
  invalid,
  showLabel,
  strength,
  onChange,
  ref,
  ...props
}: PasswordInputProps) {
  const control = useControlProps(props, invalid);
  const [shown, setShown] = useState(false);
  const [length, setLength] = useState(
    typeof props.defaultValue === 'string' ? props.defaultValue.length : 0,
  );
  const counting = strength !== undefined;
  /**
   * The box, for the caller, and for the strength line: a form's reset (React resets a
   * `<form action>` after every submit, a refused one too) fires no change event, so the count
   * follows the form's `reset` event back to the box's starting value.
   */
  const attach = useCallback(
    (input: HTMLInputElement | null) => {
      forwardTo(ref, input);
      const form = counting ? input?.form : null;
      if (!input || !form) {
        return () => {
          forwardTo(ref, null);
        };
      }
      const onReset = () => {
        setLength(input.defaultValue.length);
      };
      form.addEventListener('reset', onReset);
      return () => {
        form.removeEventListener('reset', onReset);
        forwardTo(ref, null);
      };
    },
    [ref, counting],
  );
  const lineId = useId();
  const describedBy =
    [control['aria-describedby'], strength === undefined ? undefined : lineId]
      .filter(Boolean)
      .join(' ') || undefined;
  const Icon = shown ? EyeOff : Eye;
  const inBrowser = useInBrowser();
  return (
    <span className={['flex w-full flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      <span className="relative flex w-full">
        <input
          {...props}
          {...control}
          ref={attach}
          aria-describedby={describedBy}
          type={shown ? 'text' : 'password'}
          // A shown password is still a password: no spelling check sends it anywhere.
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(e) => {
            setLength(e.currentTarget.value.length);
            onChange?.(e);
          }}
          className={`${inputClassName} pr-11`}
        />
        {inBrowser ? (
          <button
            type="button"
            aria-label={showLabel}
            aria-pressed={shown}
            aria-controls={control.id}
            onClick={() => {
              setShown((s) => !s);
            }}
            className={[
              // 44 px to press on a phone (the box is 44 px tall there), 32 px on a wider screen.
              'text-text-muted hover:text-text absolute top-1/2 right-1 flex size-8 -translate-y-1/2',
              'max-md:right-0 max-md:size-11',
              'items-center justify-center rounded-sm',
              'focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-1',
            ].join(' ')}
          >
            <Icon aria-hidden className="size-4" />
          </button>
        ) : null}
      </span>
      {strength === undefined ? null : (
        <span id={lineId} aria-live="polite" className="text-text-muted text-caption">
          {strength(length)}
        </span>
      )}
    </span>
  );
}
