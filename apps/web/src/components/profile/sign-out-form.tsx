'use client';

import {
  Button,
  controlClasses,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  PasswordInput,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { endOwnSession, signOutOwnPhone } from '../../actions/sign-ins';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** The sign-in being signed out: a browser or a phone, with its name as the person reads it. */
export type Ending =
  { kind: 'session'; id: string; device: string } | { kind: 'phone'; id: string; device: string };

/** Asks for the current password, then signs the browser or phone out. */
export function SignOutForm({
  ending,
  onCancel,
  onDone,
}: {
  ending: Ending;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('profile.signIns');
  const common = useTranslations('common');
  const fields = useTranslations('fields');
  const session = useCommand(endOwnSession);
  const phone = useCommand(signOutOwnPhone);
  const { pending, failure } = ending.kind === 'session' ? session : phone;
  const [password, setPassword] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (ending.kind === 'session') {
          session.run({ sessionId: ending.id, currentPassword: password }, onDone);
        } else {
          phone.run({ id: ending.id, currentPassword: password }, onDone);
        }
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>{t('confirmTitle', { device: ending.device })}</DialogTitle>
        <DialogDescription>{t('confirmIntro')}</DialogDescription>
      </DialogHeader>
      <Field id="sign-out-password" label={t('password')}>
        <PasswordInput
          name="currentPassword"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.currentTarget.value);
          }}
          showLabel={fields('password.show')}
          inputClassName={controlClasses}
        />
      </Field>
      <FailureMessage failure={failure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" variant="danger" pending={pending}>
          {t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
