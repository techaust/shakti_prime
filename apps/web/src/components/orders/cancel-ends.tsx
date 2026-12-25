'use client';

import type { OrderCancelEndsDto, SalesOrderDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { orderCancelEnds } from '../../actions/orders';
import { momentValues } from '../date-time';
import { CustomerToldLine } from '../projects/customer-told';
import { settle } from '../screens/settle';

type Order = Pick<SalesOrderDto, 'id' | 'entityId' | 'opportunityId'>;
type Project = Exclude<OrderCancelEndsDto['project'], 'none' | null>;

const Line = ({ children }: { children: ReactNode }) => <span className="block">{children}</span>;

/** What becomes of the project's visits still to come, and who of them is told. */
function VisitsEnd({
  entityId,
  project,
  onAnswer,
}: {
  entityId: number;
  project: Project;
  onAnswer: () => void;
}) {
  const t = useTranslations('orders.cancel');
  const { count, confirmed, first } = project.visits;
  if (first === null) return null;
  return (
    <>
      <Line>
        {t.rich('visits', { ...momentValues(first), count })}{' '}
        {t('visitsTold', { count, confirmed })}
      </Line>
      {confirmed === 0 ? null : (
        <CustomerToldLine entityId={entityId} projectId={project.id} onAnswer={onAnswer} />
      )}
    </>
  );
}

function Ends({
  order,
  ends,
  onAnswer,
}: {
  order: Order;
  ends: OrderCancelEndsDto;
  onAnswer: () => void;
}) {
  const t = useTranslations('orders.cancel');
  const quantity = useTranslations('quotes.lines.quantities');
  const { stock, project, commission } = ends;
  const more = stock === null ? 0 : stock.count - stock.items.length;
  return (
    <>
      {stock === null ? (
        <Line>{t('stockUnseen')}</Line>
      ) : stock.count === 0 ? null : (
        <Line>
          {t('stock', {
            items: [
              ...stock.items.map((item) =>
                t('item', {
                  qty: quantity(item.unit, { count: Number(item.qty) }),
                  name: item.name,
                }),
              ),
              ...(more > 0 ? [t('moreItems', { count: more })] : []),
            ].join(', '),
          })}
        </Line>
      )}
      {project === null ? (
        <Line>{t('projectUnseen')}</Line>
      ) : project === 'none' ? null : (
        <>
          <Line>{t(`project.${project.becomes}`, { number: project.projectNo })}</Line>
          <VisitsEnd entityId={order.entityId} project={project} onAnswer={onAnswer} />
        </>
      )}
      {commission === true ? <Line>{t('commission')}</Line> : null}
      {order.opportunityId === null ? null : <Line>{t('leadStays')}</Line>}
    </>
  );
}

/**
 * Words that arrive above the button or the box in use push it down, on a phone with large text out
 * of the question: it is brought back into view.
 */
function keepInView() {
  const used = document.activeElement;
  if (used?.closest('[role="alertdialog"]')) used.scrollIntoView({ block: 'nearest' });
}

/**
 * What this order has that ends with it, read when the question opens: the stock set aside, its
 * project, the visits to come and whether their customer is told, a referral commission. What it
 * has not is not mentioned. It never holds the answer back: while it is read, and when it cannot
 * be, the order can be cancelled all the same (as `CustomerToldLine` is read).
 */
export function CancelEnds({ order }: { order: Order }) {
  const t = useTranslations('orders.cancel');
  const { id: orderId, entityId } = order;
  const [ends, setEnds] = useState<OrderCancelEndsDto | 'reading' | 'unread'>('reading');
  const [answers, setAnswers] = useState(0);
  const arrived = useCallback(() => {
    setAnswers((n) => n + 1);
  }, []);
  useEffect(keepInView, [ends, answers]);
  useEffect(() => {
    let gone = false;
    void settle(() => orderCancelEnds({ entityId, orderId })).then((result) => {
      if (!gone) setEnds(result.ok ? result.data : 'unread');
    });
    return () => {
      gone = true;
    };
  }, [entityId, orderId]);
  return (
    <span role="status" className="flex flex-col gap-2 empty:hidden">
      {ends === 'reading' || ends === 'unread' ? (
        <Line>{t(ends)}</Line>
      ) : (
        <Ends order={order} ends={ends} onAnswer={arrived} />
      )}
    </span>
  );
}
