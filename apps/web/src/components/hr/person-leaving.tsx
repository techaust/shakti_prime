'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { PERSON_HEADING } from '../../screens/leaving';
import { LeavesOn } from '../leaving/leaves-on';
import { useDialogPart } from '../screens/use-dialog-part';

const loadReinstate = () =>
  import('../leaving/reinstate-question').then((m) => m.ReinstateQuestion);

/** The button that undoes a leaving, which takes the focus once the person has left. */
const PUT_BACK = 'person-put-back';

const LeavingSaved = createContext<() => void>(() => undefined);

/** Reads the page again after an act on the person's last day, and minds where the focus goes. */
export const useLeavingSaved = () => use(LeavingSaved);

/**
 * The person's page around the acts on their last day, which stand in its header, its band and its
 * More. The button pressed goes once the page has read itself again: the focus is then on what
 * undoes the act, or on the person's name.
 */
export function PersonLeaving({
  active,
  leftOn,
  children,
}: {
  active: boolean;
  leftOn: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const changed = useRef(false);
  useEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    const held = document.activeElement;
    if (held !== null && held !== document.body) return;
    (document.getElementById(PUT_BACK) ?? document.getElementById(PERSON_HEADING))?.focus();
  }, [active, leftOn]);
  const saved = useMemo(
    () => () => {
      changed.current = true;
      router.refresh();
    },
    [router],
  );
  return <LeavingSaved value={saved}>{children}</LeavingSaved>;
}

/** The band of a last day still to come, whose button takes it back. */
export function LastDayAhead(props: Omit<ComponentProps<typeof LeavesOn>, 'onDone'>) {
  return <LeavesOn {...props} onDone={useLeavingSaved()} />;
}

/** *Put back on the list*, the one act on the record of somebody who left. */
export function PutBack({
  employeeId,
  name,
  leftOn,
  leaveNotBack,
}: {
  employeeId: string;
  name: string;
  leftOn: string | null;
  /** The leave cancelled when they left, which stays cancelled. */
  leaveNotBack: readonly { from: string; to: string }[];
}) {
  const t = useTranslations('hr.person');
  const saved = useLeavingSaved();
  const { Part, pending, ask } = useDialogPart(loadReinstate);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        ref={button}
        id={PUT_BACK}
        variant="secondary"
        pending={pending}
        onClick={({ currentTarget }) => {
          ask(currentTarget, () => {
            setOpen(true);
          });
        }}
      >
        {t('putBack')}
      </Button>
      {open && Part !== undefined ? (
        <Part
          employeeId={employeeId}
          name={name}
          leftOn={leftOn}
          leaveNotBack={leaveNotBack}
          returnFocusTo={() => [button.current]}
          onClose={close}
          onDone={() => {
            close();
            saved();
          }}
        />
      ) : null}
    </>
  );
}
