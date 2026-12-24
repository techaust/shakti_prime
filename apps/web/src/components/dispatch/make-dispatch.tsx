'use client';

import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { createDispatch } from '../../actions/dispatch';
import { pickHref } from '../../screens/dispatch';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Make a dispatch of the order from a hub holding its stock (`inventory.dispatch.create`): a
 * delivery to the customer's site, or a collection at the hub. The new dispatch opens on its
 * picking screen.
 */
export function MakeDispatch({
  entityId,
  salesOrderId,
  hubs,
}: {
  entityId: number;
  salesOrderId: string;
  hubs: { hubId: string; hubName: string; lines: number }[];
}) {
  const t = useTranslations('dispatch.order');
  const router = useRouter();
  const create = useCommand(createDispatch);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {hubs.map((hub) => (
          <li key={hub.hubId} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-full sm:basis-0">
              {t('hub', { hub: hub.hubName, lines: hub.lines })}
            </span>
            {(['delivery', 'collect'] as const).map((kind) => (
              <Button
                key={kind}
                variant={kind === 'delivery' ? 'primary' : 'secondary'}
                pending={create.pending}
                onClick={() => {
                  create.run({ entityId, kind, salesOrderId, hubId: hub.hubId }, (answer) => {
                    toast.success(t('made', { number: answer.dispatchNo }));
                    router.push(pickHref(answer.dispatchId));
                  });
                }}
              >
                {kind === 'delivery' ? t('makeDelivery') : t('makeCollection')}
              </Button>
            ))}
          </li>
        ))}
      </ul>
      {create.failure === undefined ? null : <FailureMessage failure={create.failure} />}
    </div>
  );
}
