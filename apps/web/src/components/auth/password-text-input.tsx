'use client';

// The one module, not the package's index: the public pages load nothing else of the kit (WEB-1).
import { PasswordInput } from '@shakti/ui/password-input';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { PASSWORD_MIN_LENGTH } from '../../screens/theme-values';
import { LARGE_BOX, validityMessage } from '../form';

/**
 * A password box for the sign-in, set-password, change-password and authenticator forms (SR1-L3):
 * `TextInput`'s look and messages, with the Show password toggle of `@shakti/ui`. A new password
 * (`newPassword`) carries the plain strength line under it: how many characters so far against
 * the minimum, and that the breach check runs when the form is saved.
 */
export function PasswordTextInput({
  invalid = false,
  errorId,
  newPassword = false,
  large = false,
  onInvalid,
  onInput,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  invalid?: boolean;
  errorId?: string;
  newPassword?: boolean;
  /** The box of a public page (`LARGE_BOX`). */
  large?: boolean;
}) {
  const t = useTranslations('fields');
  return (
    <PasswordInput
      {...props}
      invalid={invalid}
      aria-describedby={invalid ? errorId : undefined}
      showLabel={t('password.show')}
      strength={
        newPassword
          ? (count) =>
              count >= PASSWORD_MIN_LENGTH
                ? t('password.longEnough')
                : t('password.tooShort', { count, min: PASSWORD_MIN_LENGTH })
          : undefined
      }
      onInvalid={(e) => {
        e.currentTarget.setCustomValidity(validityMessage(e.currentTarget, t));
        onInvalid?.(e);
      }}
      onInput={(e) => {
        e.currentTarget.setCustomValidity('');
        onInput?.(e);
      }}
      inputClassName={
        large
          ? LARGE_BOX
          : 'bg-surface border-border-strong text-text h-9 w-full rounded-md border px-3 max-md:h-11'
      }
    />
  );
}
