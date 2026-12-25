import type { PrivacyItemDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { Route } from 'next';
import { customerHref } from '../../screens/customers';
import { formatDate, formatRupees } from '../../screens/format';
import { useItemText } from './use-item-text';

// One record of an erasure as the case shows it, whether it is asked about or goes unasked.

/** Longer words are cut here, with the whole of them behind one press. */
const SHOWN_WORDS = 240;

/** What a record is and where it belongs: never its author, which nothing here can tell. */
export function ItemAbout({
  item,
  entityId,
  companies,
}: {
  item: PrivacyItemDto;
  /** The case's company, which is not named again. */
  entityId: number;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy.choices');
  const detail = useItemText().itemDetail(item.kind, item.detail);
  const company = item.entityId === null ? undefined : companies[item.entityId];
  const { customer } = item;
  const link = (words: React.ReactNode, to: Route) => (
    <Link href={to} className="text-accent-text break-words hover:underline">
      {words}
    </Link>
  );
  return (
    <p className="text-text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {detail === undefined ? null : <span>{detail}</span>}
      <span>{formatDate(item.at)}</span>
      {company === undefined || item.entityId === entityId ? null : <span>{company}</span>}
      {item.owner === null ? null : <span>{t('owner', { name: item.owner })}</span>}
      {customer === null || customer.name === '' ? null : (
        <span className="break-words">
          {item.kind === 'customer'
            ? link(customer.name, customerHref(customer.id, entityId))
            : t.rich('onCustomer', {
                name: customer.name,
                // An enquiry is worked on its customer's page, in the list of them.
                link: (name) =>
                  link(
                    name,
                    `${customerHref(customer.id, item.entityId ?? entityId)}${
                      item.kind === 'lead' || item.kind === 'answers' ? '#account-leads' : ''
                    }` as Route,
                  ),
              })}
        </span>
      )}
      {item.namesAsker && item.enquiry === null ? (
        <StatusBadge tone="neutral">{t('named')}</StatusBadge>
      ) : null}
    </p>
  );
}

/** What is known of who asked on an enquiry, which nothing in its own words says. */
export function ItemEnquiry({ item }: { item: PrivacyItemDto }) {
  const t = useTranslations('privacy.choices.enquiry');
  if (item.enquiry === null) return null;
  const { theirs, names, asked } = item.enquiry;
  const said = [
    theirs ? t('theirs') : names === null ? undefined : t('names', { name: names }),
    // Whom it named before is not told where their name is gone.
    ...asked
      .filter((a) => a.how !== 'before' || a.name !== null)
      .map((a) =>
        t(`asked.${a.name === null ? 'unknown' : a.how}`, {
          name: a.name ?? '',
          digits: a.phoneLast4 ?? 'none',
          when: formatDate(a.at),
        }),
      ),
  ].filter((words) => words !== undefined);
  return said.length === 0 ? null : <p className="break-words">{said.join(' ')}</p>;
}

/** What was answered on another person's enquiry since this one asked on it. */
export function ItemAnswers({ item }: { item: PrivacyItemDto }) {
  const t = useTranslations('privacy.choices.answered');
  if (item.answers === null) return null;
  const { consumerNo, monthlyBill, sizings } = item.answers;
  const said = [
    consumerNo === null ? undefined : t('consumerNo', { number: consumerNo }),
    monthlyBill === null ? undefined : t('monthlyBill', { amount: formatRupees(monthlyBill) }),
    sizings === 0 ? undefined : t('sizings', { count: sizings }),
  ].filter((words) => words !== undefined);
  return said.length === 0 ? null : <p className="break-words">{said.join(' ')}</p>;
}

/** A record's own words, long ones behind one press. */
export function ItemWords({ item }: { item: PrivacyItemDto }) {
  const t = useTranslations('privacy.choices');
  const text = item.text ?? '';
  // A customer's row has named it already.
  if (item.kind === 'customer' && text !== '' && text === item.customer?.name) return null;
  if (text === '') {
    return item.kind === 'call' ? null : <p className="text-text-muted text-sm">{t('noWords')}</p>;
  }
  if (text.length <= SHOWN_WORDS) {
    return <p className="break-words whitespace-pre-line">{text}</p>;
  }
  return (
    <>
      <p className="break-words whitespace-pre-line">{`${text.slice(0, SHOWN_WORDS).trimEnd()}…`}</p>
      <Fold title={t('readAll')}>
        <p className="break-words whitespace-pre-line">{text}</p>
      </Fold>
    </>
  );
}
