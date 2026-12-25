'use client';

import type {
  DealerOrderCreditDto,
  SalesOrderDto,
  SalesOrderBuilderDto,
  SalesOrderPreviewDto,
} from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createOrder, previewOrder, searchOrderItems } from '../../actions/orders';
import { orderHref } from '../../screens/orders';
import { DealerCredit, WillBeHeld } from '../sales-builder/dealer-credit';
import { ListMissing } from '../sales-builder/list-missing';
import type { DraftLine } from '../sales-builder/draft-lines';
import { useSayEarlier } from '../sales-builder/use-say-earlier';
import { SalesBuilder, type BuilderPage } from '../sales-builder/sales-builder';
import { usePress } from '../screens/use-press';
import { PageLayout } from '../shell/page-layout';
import { UnconfirmedOrders } from './unconfirmed-orders';

/**
 * A dealer's order without a quote (docs/03-roadmap-appendix/phase1.md §8.3, SAL-06), in the form a
 * quote is made in (`SalesBuilder`), with the dealer's credit beside the total: over the limit, or
 * past the credit days, it says before the order is made that an Executive must release it.
 */
export function OrderBuilder({
  builder,
  credit,
  page,
  setsLists,
}: {
  builder: SalesOrderBuilderDto;
  /** The dealer's credit before anything is typed; null for someone who may not read it. */
  credit: DealerOrderCreditDto | null;
  page: BuilderPage;
  /** The person may choose the dealer's price list, or approve one. */
  setsLists: boolean;
}) {
  const t = useTranslations('orders.builder');
  const router = useRouter();
  const [done, setDone] = useState(false);
  const { entityId, accountId } = builder;
  const sayEarlier = useSayEarlier('order');
  /** Opens the order; one an earlier press made says so, and what differs from the lines pressed. */
  const open = (order: SalesOrderDto, earlier: boolean, chosen?: readonly DraftLine[]) => {
    setDone(true);
    if (earlier) sayEarlier({ number: order.soNo, lines: order.lines }, chosen);
    else toast.success(t('made', { number: order.soNo }));
    router.push(orderHref(order.entityId, order.id));
  };
  const make = usePress(createOrder, {
    place: `order:${String(entityId)}:${accountId}`,
    onEarlier: (order) => {
      open(order, true);
    },
  });
  if (builder.tierName === null || builder.priceListId === null) {
    return (
      <PageLayout {...page} width="detail">
        <ListMissing
          what={builder.tierName === null ? 'tier' : 'list'}
          setsLists={setsLists}
          accountId={accountId}
          entityId={entityId}
        />
        <p>
          <Button asChild variant="secondary">
            <Link href={page.back.href}>{t('chooseAnother')}</Link>
          </Button>
        </p>
      </PageLayout>
    );
  }
  return (
    <SalesBuilder<SalesOrderPreviewDto>
      kind="order"
      entityId={entityId}
      startsWith={[]}
      kitsOffered={false}
      page={page}
      done={done}
      search={(q) => searchOrderItems({ entityId, accountId, q })}
      preview={(lines) => previewOrder({ entityId, accountId, lines: lines.map(itemLine) })}
      make={{
        label: t('create'),
        pending: make.pending,
        run: (lines, seen, chosen) => {
          make.run({ entityId, accountId, lines: lines.map(itemLine), seen }, (order, earlier) => {
            open(order, earlier, chosen);
          });
        },
        unsure: make.unsure,
        lookAgain: () => {
          make.lookAgain(open);
        },
      }}
      failure={make.failure}
      before={
        done ? null : <UnconfirmedOrders entityId={entityId} unconfirmed={builder.unconfirmed} />
      }
      warning={(answer) => <WillBeHeld credit={answer === undefined ? credit : answer.credit} />}
      besideTotal={(answer, old) => {
        const now = answer === undefined ? credit : answer.credit;
        return now === null ? null : (
          <div className={`border-border border-t pt-3 ${old ? 'text-text-muted' : ''}`}>
            <DealerCredit credit={now} />
          </div>
        );
      }}
      aside={
        <p className="text-text-muted text-body-dense">
          {t('pricedFrom', { list: builder.tierName })}
        </p>
      }
    />
  );
}

/** An order is of items alone, sold as goods: a line has no kit and no work with it. */
const itemLine = ({ itemId, qty }: { itemId?: string | undefined; qty: string }) => ({
  itemId,
  qty,
});
