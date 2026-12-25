'use client';

import type { StockCountReviewDto, StockCountState } from '@shakti/contracts';
import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { createContext, use, useState, type ReactNode } from 'react';
import { getStockCountReview } from '../../../actions/stock-counts';
import { SaveFailure } from '../../screens/save-failure';
import { useQuery } from '../../screens/use-command';
import type { MissingSerial } from './post-count-dialog';

// Each form is fetched when it is first opened.
const loadCancel = () => import('./cancel-count-dialog');
const loadPost = () => import('./post-count-dialog');

/** The count a page is about. */
interface CountKey {
  entityId: number;
  countId: string;
}

export const CountTasksContext = createContext<{
  count: CountKey;
  /** Both are told which button asked: it gets the keyboard back. */
  post: (button: HTMLElement) => void;
  cancel: (button: HTMLElement) => void;
  /** The form that posts is on its way. */
  posting: boolean;
  /** Why the count could not be read before it was cancelled. */
  failure?: ReactNode;
}>({
  count: { entityId: 0, countId: '' },
  post: () => undefined,
  cancel: () => undefined,
  posting: false,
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
  const common = useTranslations('common');
  const cancelPart = useDeferredPart(loadCancel);
  const postPart = useDeferredPart(loadPost);
  const [open, setOpen] = useState<
    | ({ task: 'cancel'; button: HTMLElement } & Awaited<ReturnType<typeof loadCancel>>)
    | ({ task: 'post'; button: HTMLElement } & Awaited<ReturnType<typeof loadPost>>)
    | undefined
  >();
  const { load, failure } = useQuery<StockCountReviewDto>();
  const close = () => {
    setOpen(undefined);
  };

  const notOpened = () => {
    toast.error(common('openFailed'));
  };

  /** One that nobody had started is read again first: what is counted since would be lost unsaid. */
  const askToCancel = (form: Awaited<ReturnType<typeof loadCancel>>, button: HTMLElement) => {
    const ask = () => {
      setOpen({ task: 'cancel', button, ...form });
    };
    if (state !== 'open') {
      ask();
      return;
    }
    load(
      () => getStockCountReview(entityId, { countId }),
      ({ count }) => {
        if (count.state === 'open') {
          ask();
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
        post: (button) => {
          postPart.request(
            [button],
            (form) => {
              setOpen({ task: 'post', button, ...form });
            },
            notOpened,
          );
        },
        cancel: (button) => {
          cancelPart.request(
            [button],
            (form) => {
              askToCancel(form, button);
            },
            notOpened,
          );
        },
        posting: postPart.pending,
        failure: failure === undefined ? undefined : <SaveFailure failure={failure} />,
      }}
    >
      {children}
      {open?.task === 'cancel' ? (
        <open.CancelCountDialog
          entityId={entityId}
          countId={countId}
          returnFocusTo={() => [open.button]}
          onClose={close}
          onCancelled={() => {
            router.refresh();
          }}
        />
      ) : null}
      {open?.task === 'post' ? (
        <open.PostCountDialog
          entityId={entityId}
          countId={countId}
          changes={changes}
          itemsDiffer={itemsDiffer}
          missing={missing}
          returnFocusTo={() => [open.button]}
          onClose={close}
        />
      ) : null}
    </CountTasksContext>
  );
}

/** Says why the last thing asked of the count did not happen. */
export function CountFailure() {
  return use(CountTasksContext).failure;
}
