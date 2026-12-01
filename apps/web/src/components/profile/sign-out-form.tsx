'use client';

import {
  Button,
  controlClasses,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  PasswordInput,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { endOwnSession, signOutOwnPhone } from '../../actions/sign-ins';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** The sign-in being signed out: a browser or a phone, with its name as the person reads it. */
export type Ending =
  { kind: 'session'; id: string; device: string } | { kind: 'phone'; id: string; device: string };

/** The dialog around `SignOutForm`, open while it is shown; a done sign-out is said in a toast. */
export function SignOutDialog({
  ending,
  onClose,
  onDone,
}: {
  ending: Ending;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('profile.signIns');
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <SignOutForm
          ending={ending}
          onCancel={onClose}
          onDone={() => {
            toast.success(t(ending.kind === 'session' ? 'doneSession' : 'donePhone'));
            onDone();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks for the current password, then signs the browser or phone out. The box is uncontrolled and
 * read only when the form is sent: a controlled box writes what is typed into its `value`
 * attribute, where the page's markup would carry the password. A refused try empties it.
 */
function SignOutForm({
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
  const box = useRef<HTMLInputElement>(null);
  const refused = failure?.attempt;
  useEffect(() => {
    if (refused !== undefined && box.current) box.current.value = '';
  }, [refused]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const typed = new FormData(e.currentTarget).get('currentPassword');
        const password = typeof typed === 'string' ? typed : '';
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
          ref={box}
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
