'use client';

import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { use, useRef, type ReactNode } from 'react';
import { recountStockCount } from '../../../actions/stock-counts';
import { SaveFailure } from '../../screens/failure';
import { useCommand } from '../../screens/use-command';
import { CountTasksContext } from './count-tasks';

/** Opens the question that posts the count. */
export function PostCountButton({ children }: { children: ReactNode }) {
  const { post } = use(CountTasksContext);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      onClick={() => {
        post(() => [button.current]);
      }}
    >
      {children}
    </Button>
  );
}

/** Asks for an item in a bin to be counted again; the page then says so in its row. */
export function CountAgainButton({
  binId,
  itemId,
  itemName,
  binCode,
}: {
  binId: string;
  itemId: string;
  itemName: string;
  binCode: string;
}) {
  const t = useTranslations('inventory.counts.review');
  const router = useRouter();
  const { count } = use(CountTasksContext);
  const again = useCommand(recountStockCount);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        pending={again.pending}
        aria-label={t('recountItem', { name: itemName, bin: binCode })}
        onClick={() => {
          again.run({ ...count, binId, itemId }, () => {
            toast.success(t('recountAsked'));
            router.refresh();
          });
        }}
      >
        {t('recount')}
      </Button>
      {again.failure === undefined ? null : <SaveFailure failure={again.failure} />}
    </span>
  );
}
