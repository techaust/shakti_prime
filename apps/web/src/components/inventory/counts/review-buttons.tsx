'use client';

import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { use, useRef, useState, type ReactNode } from 'react';
import { recountStockCount } from '../../../actions/stock-counts';
import { FailureWords } from '../../screens/save-failure';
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

/**
 * Asks for an item in a bin to be counted again, once the person has said yes: the count goes back
 * to its counter. The page then says so in the item's row.
 */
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
  const [asked, setAsked] = useState(false);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        aria-label={t('recountItem', { name: itemName, bin: binCode })}
        onClick={() => {
          setAsked(true);
        }}
      >
        {t('recount')}
      </Button>
      {asked ? (
        <Question
          open
          onOpenChange={setAsked}
          title={t('recountTitle', { name: itemName })}
          detail={t('recountIntro', { bin: binCode })}
          confirmLabel={t('recount')}
          keepLabel={t('recountKeep')}
          failed={t('recountFailed')}
          pending={again.pending}
          {...(again.failure === undefined
            ? {}
            : { error: <FailureWords failure={again.failure} /> })}
          onConfirm={() => {
            again.run({ ...count, binId, itemId }, () => {
              toast.success(t('recountAsked'));
              setAsked(false);
              router.refresh();
            });
          }}
        />
      ) : null}
    </span>
  );
}
