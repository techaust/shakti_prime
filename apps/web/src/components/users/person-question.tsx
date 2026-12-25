'use client';

import type { UserDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { clearSignInLock, inviteUser, resetTwoFactor } from '../../actions/admin';
import type { ActionResult } from '../../actions/result';
import { useFailureSentence } from '../companies/failure-sentence';
import { useCommand } from '../screens/use-command';

/**
 * What is done about a person's way in, each after a question of its own. Suspending and
 * reactivating them have theirs in `components/leaving`, which Home asks too.
 */
export type PersonAct = 'reset' | 'letIn' | 'inviteAgain';

type Action = (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<unknown>>;

const ACTIONS: Record<PersonAct, Action> = {
  reset: resetTwoFactor,
  letIn: clearSignInLock,
  inviteAgain: inviteUser,
};

const WORDS = {
  reset: 'resetDialog',
  letIn: 'liftLockDialog',
  inviteAgain: 'inviteAgainDialog',
} as const satisfies Record<PersonAct, string>;

/** What each act sends: somebody still invited is invited again as they were, and keeps their roles. */
const inputOf = (act: PersonAct, user: UserDto): object =>
  act === 'inviteAgain'
    ? {
        email: user.email,
        displayName: user.displayName,
        entityRoles: user.entityRoles.map(({ entityId, roleKey }) => ({ entityId, roleKey })),
      }
    : { userId: user.id };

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
          : t(`${words}.intro`, { email: user.email })
      }
      confirmLabel={t(`${words}.submit`)}
      keepLabel={t(`${words}.keep`)}
      serious={act === 'reset'}
      pending={pending}
      error={refusal}
      onConfirm={() => {
        run(inputOf(act, user), () => {
          toast.success(t(`${words}.done`, { name, email: user.email }));
          onDone();
        });
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
