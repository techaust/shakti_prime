'use client';

import type { EmployeeSheetDto, LeaveBalanceDto } from '@shakti/contracts';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps } from 'react';
import { editPersonHref } from '../../screens/staff';
import type { LeavingFacts } from '../leaving/left-question';
import { useDialogPart } from '../screens/use-dialog-part';
import { useLeavingSaved } from './person-leaving';

const loadChangeLeave = () => import('./change-leave-dialog').then((m) => m.ChangeLeaveDialog);
const loadAskLeave = () => import('./leave-request-form').then((m) => m.AskLeaveForPersonDialog);
const loadLeft = () => import('../leaving/left-question').then((m) => m.LeftQuestion);

type Asked = 'change-leave' | 'ask-leave' | 'left';

/**
 * What HR does beside changing a person's details, for the header's More: the leave they have left,
 * leave asked for in their name, their sign-in, and their last day (`hr.employee.deactivate`),
 * until which they work as before. Each opens its own question, fetched when it is asked for.
 */
export function PersonMore({
  employeeId,
  name,
  leftOn,
  balances,
  leaveTypes,
  leaving,
  companies,
  signInHref,
}: {
  employeeId: string;
  name: string;
  /** A last day already given that is not over yet. */
  leftOn: string | null;
  balances: readonly LeaveBalanceDto[];
  leaveTypes: EmployeeSheetDto['leaveTypes'];
  /** What the question before *Mark as left* says. */
  leaving: LeavingFacts;
  companies: Readonly<Record<number, string>>;
  /** Their sign-in, for whoever may open it. */
  signInHref: string | undefined;
}) {
  const t = useTranslations('hr.person');
  const shell = useTranslations('shell');
  const router = useRouter();
  const leavingSaved = useLeavingSaved();
  const button = useRef<HTMLButtonElement>(null);
  const { Part: ChangeLeave, ask: askChangeLeave } = useDialogPart(loadChangeLeave);
  const { Part: AskLeave, ask: askAskLeave } = useDialogPart(loadAskLeave);
  const { Part: Left, ask: askLeft } = useDialogPart(loadLeft);
  const [asked, setAsked] = useState<Asked>();

  const opens =
    (what: Asked, ask: (button: HTMLElement, then: () => void) => void): (() => void) =>
    () => {
      // The menu's own item has gone by the time the question is there.
      ask(document.body, () => {
        setAsked(what);
      });
    };
  const close = () => {
    setAsked(undefined);
  };
  const saved = () => {
    close();
    router.refresh();
  };
  const items: MoreItem[] = [
    {
      id: 'change-leave',
      label: t('changeLeave'),
      onSelect: opens('change-leave', askChangeLeave),
    },
    { id: 'ask-leave', label: t('askLeave'), onSelect: opens('ask-leave', askAskLeave) },
    ...(signInHref === undefined
      ? []
      : [{ id: 'sign-in', label: t('openSignIn'), href: signInHref }]),
    {
      id: 'left',
      label: t(leftOn === null ? 'markLeft' : 'changeLastDay'),
      serious: true,
      onSelect: opens('left', askLeft),
    },
  ];
  const question = { employeeId, name, returnFocusTo: () => [button.current], onClose: close };
  return (
    <>
      <MoreMenu
        label={t('more', { name })}
        items={items}
        failed={shell('moreFailed')}
        buttonRef={button}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      />
      {asked === 'left' && Left !== undefined ? (
        <Left
          {...question}
          leftOn={leftOn}
          facts={leaving}
          companies={companies}
          onLinkSignIn={() => {
            router.push(editPersonHref(employeeId, 'sign-in'));
          }}
          onDone={() => {
            close();
            leavingSaved();
          }}
        />
      ) : null}
      {asked === 'change-leave' && ChangeLeave !== undefined ? (
        <ChangeLeave {...question} balances={balances} onSaved={saved} />
      ) : null}
      {asked === 'ask-leave' && AskLeave !== undefined ? (
        <AskLeave {...question} types={leaveTypes} onSaved={saved} />
      ) : null}
    </>
  );
}
