'use client';

import type { UserDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { clearSignInLock, reactivateUser, resetTwoFactor, suspendUser } from '../../actions/admin';
import type { ActionResult } from '../../actions/result';
import { useFailureSentence } from '../companies/failure-sentence';
import { useCommand } from '../screens/use-command';

/** What is done to a person's access, each after a question of its own. */
export type PersonAct = 'suspend' | 'reactivate' | 'reset' | 'letIn';

type Action = (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<unknown>>;

const ACTIONS: Record<PersonAct, Action> = {
  suspend: suspendUser,
  reactivate: reactivateUser,
  reset: resetTwoFactor,
  letIn: clearSignInLock,
};

const WORDS = {
  suspend: 'suspendDialog',
  reactivate: 'reactivateDialog',
  reset: 'resetDialog',
  letIn: 'liftLockDialog',
} as const satisfies Record<PersonAct, string>;

/** The longest reason the command keeps. */
const REASON_MAX = 200;

/**
 * The question before a person's access changes: what happens to them, and, for a reset and a
 * sign-in let through, to confirm by phone or in person who is asking (docs/07-security.md §2).
 * Drawn for one opening, so each has a key of its own and shows only its own failure.
 */
export function PersonQuestion({
  act,
  user,
  returnFocusTo,
  onDone,
  onClose,
}: {
  act: PersonAct;
  user: UserDto;
  returnFocusTo: ReturnFocusTo;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('users');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(ACTIONS[act]);
  const refusal = useFailureSentence(failure);
  const words = WORDS[act];
  const name = user.displayName;
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t(`${words}.title`, { name })}
      detail={
        act === 'reset'
          ? `${t('resetDialog.intro')} ${t('resetDialog.effect')}`
          : act === 'reactivate' && user.lastLoginAt === null
            ? t('reactivateDialog.neverSignedIn')
            : t(`${words}.intro`)
      }
      confirmLabel={t(`${words}.submit`)}
      keepLabel={t(`${words}.keep`)}
      serious={act === 'suspend' || act === 'reset'}
      pending={pending}
      error={refusal}
      {...(act === 'suspend'
        ? {
            reason: {
              label: t('suspendDialog.reason'),
              helper: t('suspendDialog.reasonHelper'),
              required: false,
              maxLength: REASON_MAX,
              missingText: '',
            },
          }
        : {})}
      onConfirm={(reason) => {
        run({ userId: user.id, ...(reason === '' ? {} : { reason }) }, () => {
          toast.success(t(`${words}.done`, { name }));
          onDone();
        });
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
