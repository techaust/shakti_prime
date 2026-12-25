import type { PrivacyItemDto, PrivacyItemsDto, PrivacyRequestDto } from '@shakti/contracts';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { PRIVACY_ERASED_RECORDS } from '../../screens/contract-values';
import { formatCount } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { privacyCaseHref, privacyItemGroups, privacyItemKey } from '../../screens/privacy';
import { ItemAbout, ItemWords } from './item-parts';
import { usePrivacyText } from './use-privacy-text';

// What an erasure case only tells, drawn on the server so that the page ships no script for it.

/** The other people named before "and N more". */
const SHOWN_PEOPLE = 10;

/** An order's number, as a link where the viewer may open the order. */
function OrderNo({ order }: { order: { id: string; no: string; entityId: number | null } }) {
  return order.entityId === null ? (
    order.no
  ) : (
    <Link href={orderHref(order.entityId, order.id)} className="text-accent-text underline">
      {order.no}
    </Link>
  );
}

/** One record that goes without being asked about, to look at. */
function Theirs({
  item,
  entityId,
  companies,
}: {
  item: PrivacyItemDto;
  entityId: number;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy.choices');
  return (
    <li className="border-border flex flex-col gap-1 border-b py-2 last:border-b-0">
      <ItemAbout item={item} entityId={entityId} companies={companies} />
      {item.closed === null ? (
        <ItemWords item={item} />
      ) : (
        <p className="text-text-muted text-sm">{t('theirsHidden')}</p>
      )}
    </li>
  );
}

/** The other people of the person's customers, by name. */
function Others({ names }: { names: readonly string[] }) {
  const t = useTranslations('privacy');
  const format = useFormatter();
  if (names.length === 0) return null;
  return (
    <p className="text-sm break-words">
      {t('erasure.others', {
        names: format.list([
          ...names.slice(0, SHOWN_PEOPLE),
          ...(names.length > SHOWN_PEOPLE
            ? [t('erasure.othersMore', { count: names.length - SHOWN_PEOPLE })]
            : []),
        ]),
      })}
    </p>
  );
}

/** What goes without being asked about, by kind, with a way to look at each. */
function Own({
  request,
  before: { own, theirs },
  companies,
}: {
  request: PrivacyRequestDto;
  before: PrivacyItemsDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy');
  const format = useFormatter();
  const total = own.reduce((n, o) => n + o.count, 0);
  if (own.length === 0) return null;
  const list = format.list(own.map((o) => t(`items.${o.kind}`, { count: o.count })));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        {t(request.erasedAt === null ? 'erasure.theirs' : 'erasure.theirsSince', { list })}{' '}
        <Link
          href={privacyCaseHref(request.entityId, request.id, theirs === null)}
          scroll={false}
          prefetch={false}
          className="text-accent-text underline"
        >
          {theirs === null ? t('erasure.theirsShow') : t('erasure.theirsHide')}
        </Link>
      </p>
      {theirs === null ? null : (
        <section aria-label={t('erasure.theirsLabel')} className="min-w-0">
          {privacyItemGroups(theirs).map((g) => (
            <Fold
              key={g.kind}
              open
              title={t(`choices.kinds.${g.kind}`)}
              count={formatCount(own.find((o) => o.kind === g.kind)?.count ?? g.items.length)}
            >
              <ul className="flex flex-col">
                {g.items.map((item) => (
                  <Theirs
                    key={privacyItemKey(item)}
                    item={item}
                    entityId={request.entityId}
                    companies={companies}
                  />
                ))}
              </ul>
            </Fold>
          ))}
          {theirs.length < total ? (
            <p className="text-text-muted text-sm">
              {t('erasure.theirsMore', { shown: theirs.length, total })}
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}

/**
 * What the Executive knows before they erase (fu-erase-own, point 4): the other people of the
 * customer, what goes without being asked about, by kind, with a way to look at each, and the
 * orders under way.
 */
export function ErasureBefore({
  request,
  before,
  companies,
}: {
  request: PrivacyRequestDto;
  before: PrivacyItemsDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy');
  const { others, people, orders } = before;
  if (request.subject.kind === 'employee') {
    return <p className="text-sm">{t('erasure.staffKept')}</p>;
  }
  return (
    <>
      {orders.length === 0 ? null : (
        <NoticeBand
          tone="plain"
          title={t('erasure.openOrders', { count: orders.length })}
          detail={t.rich('erasure.openOrdersDetail', {
            orders: () => (
              <>
                {orders.map((o, i) => (
                  <span key={o.id}>
                    {i === 0 ? null : ', '}
                    <OrderNo order={o} />
                  </span>
                ))}
              </>
            ),
          })}
        />
      )}
      <Others names={others} />
      {people > 1 ? <p className="text-sm">{t('erasure.typedTwice', { count: people })}</p> : null}
      <Own request={request} before={before} companies={companies} />
    </>
  );
}

/**
 * What waits for which order and, once one of them has closed, what was written since and is
 * shown to be the person's, and who else is on the customer: somebody typed in again meanwhile is
 * one of them.
 */
export function ErasureWaits({
  request,
  before,
  companies,
}: {
  request: PrivacyRequestDto;
  /** Undefined for a viewer who erases nothing, and when it could not be read. */
  before: PrivacyItemsDto | undefined;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy');
  const waiting = request.erasure?.waiting ?? [];
  if (waiting.length === 0) return null;
  return (
    <>
      <ul
        aria-label={t('erasure.waitListLabel')}
        className="flex list-disc flex-col gap-1 ps-6 text-sm"
      >
        {waiting.map((w) => (
          <li key={`${w.record}:${w.orderId}`}>
            {t.rich('erasure.waitLine', {
              record: t(`waiting.${w.record}`, { count: w.count }),
              order: () => (
                <OrderNo
                  order={{
                    id: w.orderId,
                    no: w.orderNo,
                    entityId: request.waitingOrders.includes(w.orderId) ? request.entityId : null,
                  }}
                />
              ),
            })}
          </li>
        ))}
      </ul>
      {before === undefined ? null : (
        <>
          <Others names={before.others} />
          <Own request={request} before={before} companies={companies} />
        </>
      )}
    </>
  );
}

/**
 * Once erased: what went, what was kept with why, and where a name may still stand because no free
 * text is searched for it.
 */
export function ErasureAfter({
  request,
  askDays,
}: {
  request: PrivacyRequestDto;
  /** The days a question to the assistant is kept after it was last used. */
  askDays: number;
}) {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  const { erasure } = request;
  if (erasure === null) return null;
  const erased = PRIVACY_ERASED_RECORDS.filter((r) => (erasure.erased[r] ?? 0) > 0);
  return (
    <>
      <h3 className="font-medium">{t('erasure.erasedTitle')}</h3>
      {erased.length > 0 ? (
        <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
          {erased.map((r) => (
            <li key={r}>
              {t(`erased.${r}`, {
                count: erasure.erased[r] ?? 0,
                shown: formatCount(erasure.erased[r] ?? 0),
              })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">{t('erasure.nothingErased')}</p>
      )}
      <h3 className="font-medium">{t('erasure.keptTitle')}</h3>
      <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
        {erasure.kept.map((k) => (
          <li key={`${k.record}:${k.reason}`}>
            {t('erasure.keptLine', {
              record: text.kept(k.record, k.reason),
              why: text.why(k.reason),
            })}
          </li>
        ))}
      </ul>
      {request.subject.kind === 'employee' ? null : (
        <p className="text-sm">{t('erasure.notSearched', { days: askDays })}</p>
      )}
    </>
  );
}
