'use client';

import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { createDispatch } from '../../actions/dispatch';
import { pickHref } from '../../screens/dispatch';
import { FailureMessage } from '../screens/failure';
import { useRecord, useRecordCommand } from '../screens/record-watch';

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
  const common = useTranslations('common.record');
  const create = useRecordCommand(createDispatch, {
    place: `dispatch:${salesOrderId}`,
    onEarlier: (answer) => {
      open(answer, true);
    },
  });
  const held = useRecord().standing !== 'known' || create.unsure;

  function open(answer: { dispatchId: string; dispatchNo: number | string }, earlier: boolean) {
    toast.success(t(earlier ? 'madeEarlier' : 'made', { number: answer.dispatchNo }));
    router.push(pickHref(answer.dispatchId));
  }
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
                disabled={held}
                onClick={() => {
                  create.run({ entityId, kind, salesOrderId, hubId: hub.hubId }, open);
                }}
              >
                {kind === 'delivery' ? t('makeDelivery') : t('makeCollection')}
              </Button>
            ))}
          </li>
        ))}
      </ul>
      {create.failure === undefined ? null : <FailureMessage failure={create.failure} />}
      {/* Where no notice of the page looks for it (an order without its prices). */}
      {create.failure !== undefined && create.unsure ? (
        <Button
          variant="secondary"
          className="self-start"
          pending={create.pending}
          onClick={() => {
            create.lookAgain(open);
          }}
        >
          {common('lookAgain')}
        </Button>
      ) : null}
    </div>
  );
}
