import type {
  DealerOrderCreditDto,
  OrderContactDto,
  OrderPaidDto,
  SalesOrderDto,
} from '@shakti/contracts';
import { Button, type CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { CallIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { customerHref } from '../../screens/customers';
import { formatPhone, formatRupees } from '../../screens/format';
import { DealerCredit } from '../sales-builder/dealer-credit';

/**
 * Beside every view of an order: its total; what is paid of it and still to pay, for whoever reads
 * payments; while a dealer's order is a draft, how it stands against their credit; and whom to call
 * about it, by the rule of the customer's own page. Every sum is the server's.
 */
export function OrderAside({
  order,
  paid,
  credit,
  contact,
}: {
  order: SalesOrderDto;
  paid: OrderPaidDto | undefined;
  credit: DealerOrderCreditDto | null;
  /** Their main contact, for whoever reads the customer. */
  contact: OrderContactDto;
}) {
  const t = useTranslations('orders.page');
  const amount = (id: string, label: string, value: string): CardField => ({
    id,
    label,
    value: formatRupees(value),
    numeric: true,
  });
  return (
    <>
      <div className="border-border flex flex-col gap-3 rounded-xl border p-4">
        <p className="flex flex-col">
          <span className="text-text-muted">{t('withGst')}</span>
          <span className="text-figure tabular-nums">{formatRupees(order.totals.grandTotal)}</span>
        </p>
        <Facts
          items={[
            ...(paid?.planned === true
              ? [amount('paid', t('paid'), paid.paid), amount('toPay', t('toPay'), paid.toPay)]
              : []),
            ...(order.tierName === null
              ? []
              : [{ id: 'tier', label: t('tier'), value: order.tierName }]),
          ]}
        />
        {credit === null ? null : (
          <div className="border-border border-t pt-3">
            <DealerCredit credit={credit} />
          </div>
        )}
      </div>
      <Section title={t('customer')}>
        <Link
          href={customerHref(order.accountId, order.entityId)}
          className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start font-medium underline-offset-4 hover:underline"
        >
          {order.customerName}
        </Link>
        {contact === null ? null : (
          <>
            <Facts
              items={[
                {
                  id: 'contact',
                  label: t('contact'),
                  value: (
                    <>
                      <span className="block break-words">{contact.name}</span>
                      {contact.e164 === null ? null : (
                        <span className="block tabular-nums">{formatPhone(contact.e164)}</span>
                      )}
                    </>
                  ),
                },
              ]}
            />
            {contact.mayCall && contact.e164 !== null ? (
              <Button asChild variant="secondary" size="sm" className="self-start">
                <a href={`tel:${contact.e164}`} aria-label={t('callNamed', { name: contact.name })}>
                  <CallIcon aria-hidden />
                  {t('call')}
                </a>
              </Button>
            ) : null}
          </>
        )}
      </Section>
    </>
  );
}
