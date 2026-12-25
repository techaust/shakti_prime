'use client';

import type { PermissionKey, Scope } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { setRolePermissions } from '../../actions/admin';
import type { PermissionNameKey } from '../../i18n/types';
import { costWarning, permissionMessageKey, type ChangedChoice } from '../../screens/roles';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

type Saved = Extract<Awaited<ReturnType<typeof setRolePermissions>>, { ok: true }>['data'];

/**
 * Admin › Roles: the confirmation before a role's permissions are saved, loaded on demand by the
 * role editor. It lists what changes and says how many people are signed out; one idempotency key per
 * opening, so a double press saves once.
 */
export function SaveRoleDialog({
  roleKey,
  roleName,
  grants,
  expectedVersion,
  changed,
  holderCount,
  holdsRole,
  returnFocusTo,
  onSaved,
  onClose,
}: {
  roleKey: string;
  roleName: string;
  grants: { permission: PermissionKey; scope: Scope }[];
  /** The fingerprint of the grant set the editor read, for the optimistic check. */
  expectedVersion: string;
  /** Each permission that changes, with what it was. */
  changed: readonly ChangedChoice[];
  holderCount: number;
  holdsRole: boolean;
  /** Where focus goes when the dialog closes: the Save button. */
  returnFocusTo: ReturnFocusTo;
  onSaved: (saved: Saved) => void;
  onClose: () => void;
}) {
  const t = useTranslations('adminRoles');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setRolePermissions);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run({ roleKey, grants, expectedVersion }, onSaved);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('confirm.title', { role: roleName })}</DialogTitle>
            <DialogDescription>{t('confirm.effect', { count: holderCount })}</DialogDescription>
          </DialogHeader>
          <ul aria-label={t('confirm.listLabel')} className="border-border border-t">
            {changed.map(({ key, was, now }) => {
              const warning = now === 'none' ? undefined : costWarning(key);
              return (
                <li key={key} className="border-border border-b py-2">
                  <span className="font-medium">
                    {t('confirm.change', {
                      name: t(`permissions.${permissionMessageKey(key) as PermissionNameKey}`),
                      now: t(`scope.${now}`),
                    })}
                  </span>
                  <span className="text-text-muted block">
                    {t('confirm.changeWas', { was: t(`scope.${was}`) })}
                  </span>
                  {warning === undefined ? null : (
                    <span className="text-warning block">{t(warning)}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {holdsRole ? <p className="text-text-muted">{t('confirm.you')}</p> : null}
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('confirm.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
