'use client';

import type { EmployeeSheetDto, LeaveBalanceDto } from '@shakti/contracts';
import { DateInput, toast, useDeferredPart } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps, type ComponentType } from 'react';
import { deactivateEmployee } from '../../actions/hr';
import { istDate } from '../../screens/attendance';
import { useAsking } from '../finance/use-asking';
import type { ChangeLeaveDialogProps } from './change-leave-dialog';

const loadChangeLeave = () => import('./change-leave-dialog').then((m) => m.ChangeLeaveDialog);
const loadAskLeave = () => import('./leave-request-form').then((m) => m.AskLeaveForPersonDialog);

/**
 * What HR does beside changing a person's details, for the header's More: the leave they have left,
 * leave asked for in their name, their sign-in, and that they have left (`hr.employee.deactivate`),
 * which asks for their last day. Until that day has passed they work as before, so a day still to
 * come is not taken.
 */
export function PersonMore({
  employeeId,
  name,
  balances,
  leaveTypes,
  signInHref,
}: {
  employeeId: string;
  name: string;
  balances: readonly LeaveBalanceDto[];
  leaveTypes: EmployeeSheetDto['leaveTypes'];
  /** Their sign-in, for whoever may open it. */
  signInHref: string | undefined;
}) {
  const t = useTranslations('hr.person');
  const common = useTranslations('common');
  const shell = useTranslations('shell');
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const changeLeave = useDeferredPart(loadChangeLeave);
  const askLeave = useDeferredPart(loadAskLeave);
  const [ChangeLeave, setChangeLeave] = useState<ComponentType<ChangeLeaveDialogProps>>();
  const [AskLeave, setAskLeave] =
    useState<ComponentType<ComponentProps<Awaited<ReturnType<typeof loadAskLeave>>>>>();
  const { ask, run, question } = useAsking(deactivateEmployee);
  const [leftOn, setLeftOn] = useState<string>();

  const returnFocusTo = () => [button.current];
  const close = () => {
    setChangeLeave(undefined);
    setAskLeave(undefined);
  };
  const saved = () => {
    close();
    router.refresh();
  };
  const failed = () => {
    toast.error(common('openFailed'));
  };
  const items: MoreItem[] = [
    {
      id: 'change-leave',
      label: t('changeLeave'),
      onSelect: () => {
        changeLeave.request(
          [document.body],
          (part) => {
            setChangeLeave(() => part);
          },
          failed,
        );
      },
    },
    {
      id: 'ask-leave',
      label: t('askLeave'),
      onSelect: () => {
        askLeave.request(
          [document.body],
          (part) => {
            setAskLeave(() => part);
          },
          failed,
        );
      },
    },
    ...(signInHref === undefined
      ? []
      : [{ id: 'sign-in', label: t('openSignIn'), href: signInHref }]),
    {
      id: 'left',
      label: t('hasLeft'),
      serious: true,
      onSelect: () => {
        setLeftOn(undefined);
        ask();
      },
    },
  ];
  return (
    <>
      <MoreMenu
        label={t('more', { name })}
        items={items}
        failed={shell('moreFailed')}
        buttonRef={button}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      />
      <Question
        {...question}
        serious
        title={t('leftQuestion.title', { name })}
        detail={t('leftQuestion.detail')}
        confirmLabel={t('leftQuestion.confirm')}
        keepLabel={common('notNow')}
        returnFocusTo={returnFocusTo}
        field={{
          label: t('leftQuestion.leftOn'),
          helper: t('leftQuestion.dateHelper'),
          control: <DateInput onValueChange={setLeftOn} />,
          problem:
            leftOn === undefined
              ? t('leftQuestion.leftOnMissing')
              : leftOn > istDate(new Date().toISOString())
                ? t('leftQuestion.leftOnAhead')
                : undefined,
        }}
        onConfirm={() => {
          run({ id: employeeId, leftOn }, () => t('leftQuestion.saved', { name }));
        }}
      />
      {ChangeLeave === undefined ? null : (
        <ChangeLeave
          employeeId={employeeId}
          name={name}
          balances={balances}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      )}
      {AskLeave === undefined ? null : (
        <AskLeave
          employeeId={employeeId}
          name={name}
          types={leaveTypes}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      )}
    </>
  );
}
