import type { ReturnAnswer, ReturnLineDto, ReturnSheetDto } from '@shakti/contracts';
import { StatusBadge, type CardField, type StatusTone } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { dispatchHref, plainQty } from '../../screens/dispatch';
import { formatDateTime, formatRupees } from '../../screens/format';
import { undecided, type ReturnActions } from '../../screens/returns';
import { dayWords } from '../dispatch/dispatch-words';
import { ChangeAnswer } from './change-answer';
import { ReturnTaskButton } from './return-tasks';

const muted = 'text-text-muted text-body-dense';
const link = 'text-accent-text hover:underline';

/** This many serial numbers stand under an item; more are behind their count. */
const SERIALS_SHOWN = 6;

/** The badge beside a return's title: where it stands. */
export async function ReturnBadge({ ret }: { ret: ReturnSheetDto }) {
  const t = await getTranslations('returns.record.badge');
  const left = ret.lines.filter((line) => undecided(line) > 0).length;
  const [tone, words]: [StatusTone, string] =
    ret.state === 'draft'
      ? ['info', t(ret.kind === 'customer' ? 'notHere' : 'notSent')]
      : ret.state === 'received'
        ? ['warning', t('toDecide', { count: left })]
        : ret.state === 'cancelled'
          ? ['neutral', t('cancelled')]
          : ['success', t(ret.state)];
  return <StatusBadge tone={tone}>{words}</StatusBadge>;
}

/**
 * The one thing a return waits for, with its button for a person who may do it, or who does. A
 * received one whose items the reader decides needs no band: its first item stands there.
 */
export async function ReturnBand({
  ret,
  allowed,
}: {
  ret: ReturnSheetDto;
  allowed: ReturnActions;
}) {
  const t = await getTranslations('returns.record.band');
  const words = (title: string, detail: string, who: string, action: ReactNode | undefined) => (
    <WaitBand
      tone={action === undefined ? 'others' : 'you'}
      title={title}
      detail={detail}
      {...(action === undefined ? { who } : { action })}
    />
  );
  switch (ret.state) {
    case 'draft':
      return ret.kind === 'customer'
        ? words(
            ret.customerName === null
              ? t('notBrought')
              : t('notBroughtBy', { party: ret.customerName }),
            t('notBroughtNote', { hub: ret.hubName }),
            t('storeTakesIn'),
            allowed.receive ? (
              <ReturnTaskButton task="receive">{t('takeIn')}</ReturnTaskButton>
            ) : undefined,
          )
        : words(
            t('stillHere', { hub: ret.hubName }),
            t('stillHereNote'),
            t('storeSends'),
            allowed.send ? <ReturnTaskButton task="send">{t('send')}</ReturnTaskButton> : undefined,
          );
    case 'received': {
      if (allowed.dispose) return null;
      const left = ret.lines.filter((line) => undecided(line) > 0).length;
      return words(
        t('toDecide', { count: left }),
        t('toDecideNote', { hub: ret.hubName }),
        t('storeDecides'),
        undefined,
      );
    }
    case 'cancelled':
      return (
        <NoticeBand
          tone="plain"
          title={t('cancelled')}
          {...(ret.cancelReason === null ? {} : { detail: ret.cancelReason })}
        />
      );
    case 'closed':
    case 'sent':
      return null;
  }
}

function ItemName({ line, serials }: { line: ReturnLineDto; serials: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{line.itemName}</span>
      <span className={muted}>
        {line.sku}
        {line.binCode === null ? null : `, ${line.binCode}`}
      </span>
      {serials}
    </span>
  );
}

type Words = Awaited<ReturnType<typeof getTranslations<'returns.record'>>>;

/** Serial numbers in words, behind their count when there are many. */
function serialsOf(t: Words, numbers: readonly string[]): ReactNode {
  if (numbers.length === 0) return null;
  const said = <span className={muted}>{numbers.join(', ')}</span>;
  if (numbers.length <= SERIALS_SHOWN) return said;
  return (
    <Fold title={<span className={muted}>{t('serials', { count: numbers.length })}</span>}>
      {said}
    </Fold>
  );
}

/** The items of a return as a list: what comes back or goes back, and how much. */
export async function ReturnItems({
  title,
  lines,
}: {
  title: string;
  lines: readonly ReturnLineDto[];
}) {
  const t = await getTranslations('returns.record');
  return (
    <Section title={title} note={String(lines.length)}>
      <PlainTable
        caption={title}
        rows={lines}
        rowKey={(line) => line.id}
        columns={[
          {
            id: 'item',
            header: t('item'),
            primary: true,
            cell: (line) => (
              <ItemName
                line={line}
                serials={serialsOf(
                  t,
                  line.serials.map((s) => s.serialNo),
                )}
              />
            ),
          },
          {
            id: 'qty',
            header: t('qty'),
            align: 'end',
            numeric: true,
            cell: (line) =>
              undecided(line) < Number(line.qty) && undecided(line) > 0
                ? t('leftOf', { left: plainQty(String(undecided(line))), qty: plainQty(line.qty) })
                : plainQty(line.qty),
          },
        ]}
      />
    </Section>
  );
}

const WAYS = [
  { way: 'storage', field: 'qtyToStorage', tone: 'success' },
  { way: 'surplus', field: 'qtyToSurplus', tone: 'info' },
  { way: 'scrapped', field: 'qtyScrapped', tone: 'danger' },
] as const;

/** What was decided: each item with how much of it went where, and which serial numbers. */
export async function ReturnDecided({ lines }: { lines: readonly ReturnLineDto[] }) {
  const decided = lines.filter((line) => WAYS.some(({ field }) => Number(line[field]) > 0));
  if (decided.length === 0) return null;
  const t = await getTranslations('returns.record');
  return (
    <Section title={t('decided')} note={String(decided.length)}>
      <PlainTable
        caption={t('decided')}
        rows={decided}
        rowKey={(line) => line.id}
        columns={[
          {
            id: 'item',
            header: t('item'),
            primary: true,
            cell: (line) => <ItemName line={line} serials={null} />,
          },
          {
            id: 'went',
            header: t('went'),
            cell: (line) => (
              <span className="flex flex-col items-start gap-1.5">
                {WAYS.filter(({ field }) => Number(line[field]) > 0).map(({ way, field, tone }) => (
                  <span key={way} className="flex flex-col items-start gap-0.5">
                    <StatusBadge tone={tone}>
                      {t(`ways.${way}`, { qty: plainQty(line[field]) })}
                    </StatusBadge>
                    {serialsOf(
                      t,
                      line.serials.filter((s) => s.decision === way).map((s) => s.serialNo),
                    )}
                  </span>
                ))}
              </span>
            ),
          },
        ]}
      />
    </Section>
  );
}

/**
 * What the customer gets for each item: it is sent again, or credited. Who takes returns in puts a
 * wrong answer right here, while no dispatch and no credit note rests on it.
 */
export async function ReturnAnswers({
  ret,
  changes,
}: {
  ret: ReturnSheetDto;
  /** The reader may put an answer right. */
  changes: boolean;
}) {
  const answered = ret.lines.flatMap((line) =>
    line.answer === null ? [] : [{ line, answer: line.answer }],
  );
  if (ret.kind !== 'customer' || answered.length === 0) return null;
  const t = await getTranslations('returns.answer');
  const words = await getTranslations('returns.record');
  return (
    <Section title={t('heading')} note={String(answered.length)}>
      <PlainTable
        caption={t('heading')}
        rows={answered}
        rowKey={({ line }) => line.id}
        columns={[
          {
            id: 'item',
            header: words('item'),
            primary: true,
            cell: ({ line }) => <ItemName line={line} serials={null} />,
          },
          {
            id: 'qty',
            header: words('qty'),
            align: 'end',
            numeric: true,
            cell: ({ line }) => plainQty(line.qty),
          },
          {
            id: 'answer',
            header: t('gets'),
            cell: ({ answer }) => (
              <span className="flex flex-col">
                <span className="font-medium">{t(`${answer}.name`)}</span>
                <span className={muted}>{t(`${answer}.note`)}</span>
              </span>
            ),
          },
        ]}
        {...(changes
          ? {
              actions: {
                label: t('action'),
                cell: ({ line, answer }: { line: ReturnLineDto; answer: ReturnAnswer }) => (
                  <ChangeAnswer
                    entityId={ret.entityId}
                    returnId={ret.id}
                    lineId={line.id}
                    item={line.itemName}
                    answer={answer}
                  />
                ),
              },
            }
          : {})}
      />
    </Section>
  );
}

/**
 * Why the goods come back and where they are from: the order or the purchase order, the delivery or
 * the receipt, the hub, and when each step was taken. The value at the receipt's rate arrives only
 * for a holder of `procurement.rate.read`.
 */
export async function ReturnFactsAside({
  ret,
  orderPage,
  now,
}: {
  ret: ReturnSheetDto;
  /** The page of the sales order or the purchase order, for a person who opens it. */
  orderPage: string | undefined;
  now: Date;
}) {
  const t = await getTranslations('returns.record.facts');
  const day = await dayWords(now);
  const customer = ret.kind === 'customer';
  const order = customer ? ret.soNo : ret.poNo;
  const time = (value: string) => <time dateTime={value}>{day(value)}</time>;
  const fact = (id: string, label: string, value: ReactNode): CardField => ({ id, label, value });
  const items: CardField[] = [
    ...(order === null
      ? []
      : [
          fact(
            'order',
            customer ? t('order') : t('purchaseOrder'),
            orderPage === undefined ? (
              order
            ) : (
              <Link href={orderPage} className={link}>
                {order}
              </Link>
            ),
          ),
        ]),
    fact(
      'with',
      t('cameWith'),
      customer ? (
        <Link href={dispatchHref(ret.sourceId)} className={link}>
          {t('dispatch', { number: ret.sourceNo })}
        </Link>
      ) : (
        t('receipt', { number: ret.sourceNo })
      ),
    ),
    ...(ret.place === null ? [] : [fact('place', t('place'), ret.place)]),
    fact('hub', t('hub'), ret.hubName),
    fact('recorded', t('recorded'), time(ret.createdAt)),
    ...(ret.receivedAt === null ? [] : [fact('received', t('received'), time(ret.receivedAt))]),
    ...(ret.closedAt === null ? [] : [fact('closed', t('closed'), time(ret.closedAt))]),
    ...(ret.sentAt === null ? [] : [fact('sent', t('sent'), time(ret.sentAt))]),
    ...(ret.vehicleNo === null ? [] : [fact('vehicle', t('vehicle'), ret.vehicleNo)]),
    ...(ret.ewbNo === null
      ? []
      : [
          fact(
            'eway',
            t('ewayBill'),
            <>
              <span className="tabular-nums">{ret.ewbNo}</span>
              {ret.ewbValidUntil === null ? null : (
                <span className={`${muted} block font-normal`}>
                  {t('until', { when: formatDateTime(ret.ewbValidUntil) })}
                </span>
              )}
            </>,
          ),
        ]),
    ...(ret.value === null
      ? []
      : [{ ...fact('value', t('value'), formatRupees(ret.value)), numeric: true }]),
  ];
  return (
    <aside aria-label={t('label')} className="flex min-w-0 flex-col gap-8">
      <Section
        title={
          ret.state === 'cancelled'
            ? t('whyCancelled')
            : t(ret.state === 'draft' ? `whyNext.${ret.kind}` : `why.${ret.kind}`)
        }
      >
        <p className="break-words">{ret.reason}</p>
      </Section>
      <Section title={t('from')}>
        <Facts items={items} />
      </Section>
    </aside>
  );
}
