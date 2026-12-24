'use client';

import type { StockCountReviewDto, StockCountState } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, use, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { getStockCountReview } from '../../../actions/stock-counts';
import { SaveFailure } from '../../screens/save-failure';
import { useQuery } from '../../screens/use-command';
import type { MissingSerial } from './post-count-dialog';

// Each form is fetched when it is first opened.
const CancelCountDialog = dynamic(() =>
  import('./cancel-count-dialog').then((m) => m.CancelCountDialog),
);
const PostCountDialog = dynamic(() => import('./post-count-dialog').then((m) => m.PostCountDialog));

/** The count a page is about. */
interface CountKey {
  entityId: number;
  countId: string;
}

export const CountTasksContext = createContext<{
  count: CountKey;
  post: (returnFocusTo: ReturnFocusTo) => void;
  cancel: (returnFocusTo: ReturnFocusTo) => void;
  /** Why the count could not be read before it was cancelled. */
  failure?: ReactNode;
}>({
  count: { entityId: 0, countId: '' },
  post: () => undefined,
  cancel: () => undefined,
});

/**
 * What is done with a whole count, for the buttons anywhere on its pages: posting it, and cancelling
 * it. The page is read anew with what the count now is.
 */
export function CountTasks({
  entityId,
  countId,
  state,
  changes = 0,
  itemsDiffer = 0,
  missing = [],
  children,
}: CountKey & {
  state: StockCountState;
  /** How many lines change stock when it is posted, which the post checks. */
  changes?: number;
  itemsDiffer?: number;
  /** The serial numbers it did not find, each with a reason to give. */
  missing?: readonly MissingSerial[];
  children: ReactNode;
}) {
  const t = useTranslations('inventory.counts');
  const router = useRouter();
  const [open, setOpen] = useState<{ task: 'post' | 'cancel'; to: ReturnFocusTo } | undefined>();
  const { load, failure } = useQuery<StockCountReviewDto>();
  const close = () => {
    setOpen(undefined);
  };

  /** One that nobody had started is read again first: what is counted since would be lost unsaid. */
  const cancel = (to: ReturnFocusTo) => {
    if (state !== 'open') {
      setOpen({ task: 'cancel', to });
      return;
    }
    load(
      () => getStockCountReview(entityId, { countId }),
      ({ count }) => {
        if (count.state === 'open') {
          setOpen({ task: 'cancel', to });
          return;
        }
        toast.error(t('cancelMovedOn'));
        router.refresh();
      },
    );
  };

  return (
    <CountTasksContext
      value={{
        count: { entityId, countId },
        post: (to) => {
          setOpen({ task: 'post', to });
        },
        cancel,
        failure: failure === undefined ? undefined : <SaveFailure failure={failure} />,
      }}
    >
      {children}
      {open?.task === 'cancel' ? (
        <CancelCountDialog
          entityId={entityId}
          countId={countId}
          returnFocusTo={open.to}
          onClose={close}
          onCancelled={() => {
            router.refresh();
          }}
        />
      ) : null}
      {open?.task === 'post' ? (
        <PostCountDialog
          entityId={entityId}
          countId={countId}
          changes={changes}
          itemsDiffer={itemsDiffer}
          missing={missing}
          returnFocusTo={open.to}
          onClose={close}
        />
      ) : null}
    </CountTasksContext>
  );
}

/** The rest of what a person may do with the count: other pages of it, and cancelling it last. */
export function CountMore({
  label,
  links,
  cancels,
}: {
  label: string;
  links: readonly { id: string; label: string; href: string }[];
  /** The person may cancel it, and it is not finished. */
  cancels: boolean;
}) {
  const t = useTranslations('inventory.counts');
  const shell = useTranslations('shell');
  const { cancel } = use(CountTasksContext);
  const button = useRef<HTMLButtonElement>(null);
  if (links.length === 0 && !cancels) return null;
  return (
    <MoreMenu
      label={label}
      failed={shell('moreFailed')}
      linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      buttonRef={button}
      items={[
        ...links,
        ...(cancels
          ? [
              {
                id: 'cancel',
                label: t('cancelCount'),
                serious: true,
                onSelect: () => {
                  cancel(() => [button.current]);
                },
              } satisfies MoreItem,
            ]
          : []),
      ]}
    />
  );
}

/** Says why the last thing asked of the count did not happen. */
export function CountFailure() {
  return use(CountTasksContext).failure;
}
