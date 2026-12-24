'use client';

import type { GoodsReceiptRefDto, ItemUnit, ReceiveGoodsDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, toast } from '@shakti/ui';
import { ChangedFacts, type ChangedFactsProps } from '@shakti/ui/changed-facts';
import { Facts } from '@shakti/ui/facts';
import { PhotoIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { getReceiveGoods, postGoodsReceipt } from '../../actions/purchase-orders';
import { DCR_CERTIFICATE_PATTERN } from '../../screens/contract-values';
import { purchaseHref } from '../../screens/buying-links';
import { formatDateTime } from '../../screens/format';
import { outstanding, plainQty } from '../../screens/purchase-orders';
import { quantityWords } from '../../screens/quantity-words';
import {
  movedOn,
  readReceipt,
  serialsMissing,
  type LineEntry,
  type LineProblem,
  type MovedOn,
} from '../../screens/receive-goods';
import { ScanField } from '../../screens/scan/scan-field';
import { newSerialResolver } from '../../screens/scan/scan-state';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { useFailureWords } from './failure-words';
import { FailureMessage } from '../screens/failure';

// J8: a certificate number is checked against its shape as it is scanned or typed.
const certificateResolver = newSerialResolver(DCR_CERTIFICATE_PATTERN);

const FORM = 'receive-form';
const boxId = (box: LineProblem['box'], lineId: string) => `receive-${box}-${lineId}`;

/** The refusals that say the order is not as the page shows it. */
const NOT_AS_SHOWN: ReadonlySet<string> = new Set([
  'changed_since_read',
  'purchase_order_not_open',
  'purchase_order_transition_not_allowed',
]);

/** How an order that waits for nothing any more has ended. */
const endedAs = (state: string) =>
  state === 'received' || state === 'cancelled' || state === 'closed' ? state : 'changed';

/** Quantities added up unit by unit, since pieces and metres make no sum: "32 pieces, 100 metres". */
function byUnit(lines: readonly { qty: string; unit: ItemUnit }[]): [ItemUnit, string][] {
  const sums = new Map<ItemUnit, number>();
  for (const { qty, unit } of lines) sums.set(unit, (sums.get(unit) ?? 0) + Number(qty));
  return [...sums].map(([unit, sum]) => [unit, plainQty(sum.toFixed(3))]);
}

/**
 * Receive goods against a sent purchase order (docs/03-roadmap-appendix/phase3.md §7.2, INV-04), made
 * for a phone in one hand: line by line the quantity in the unit it is bought in and the bin (the
 * hub's receiving bin unless another is chosen), and every serial of a tracked item scanned with a
 * handheld scanner or the camera, or typed. No count is filled in, so nobody saves goods that did not
 * come. While a serial is missing the main button scans it and the line says how many are left; then
 * it saves, after a question that repeats what goes into stock, what is held for checking and what is
 * still to come. No rate is on this screen: the receipt takes the order's rate on the server.
 *
 * When somebody else has received goods of the order since the person began to count, nothing is
 * saved: the page says of each line what is in now, who saved it and when, keeps what was typed, and
 * asks again before it counts goods that may be in already.
 */
export function ReceiveScreen({ data: opened }: { data: ReceiveGoodsDto }) {
  const t = useTranslations('procurement.receive');
  const units = useTranslations('procurement.units');
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  const scanWords = useTranslations('scan');
  const common = useTranslations('common');
  const failureWords = useFailureWords();
  const router = useRouter();
  const post = useCommand(postGoodsReceipt);
  const again = useQuery<ReceiveGoodsDto>();
  // The order as the person has it before them: read again once somebody else received goods of it.
  const [data, setData] = useState(opened);
  const [moved, setMoved] = useState<MovedOn & { attempt: number }>();
  const { order, bins } = data;
  const waits = order.state === 'sent' || order.state === 'partially_received';
  const receivingBin = bins.find((b) => b.kind === 'receiving')?.id ?? bins[0]?.id ?? '';
  const [entries, setEntries] = useState<Record<string, LineEntry>>(() =>
    Object.fromEntries(
      order.lines.map((l) => [
        l.id,
        { qty: '', binId: receivingBin, serials: [], certificate: [] },
      ]),
    ),
  );
  /** A line somebody began to count stays on the page, also when all of it is in by now. */
  const begun = (id: string) => {
    const entry = entries[id];
    return (
      entry !== undefined &&
      (entry.qty.trim() !== '' || entry.serials.length + entry.certificate.length > 0)
    );
  };
  const open = order.lines.filter((l) => outstanding(l.qty, l.qtyReceived) !== '0' || begun(l.id));
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState<{ iso?: string | undefined; text: string }>({
    text: '',
  });
  // What is wrong is said once Save was pressed, and goes from a box as soon as it is put right.
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  // Once saved, the buttons stay held until the order's page opens, so nothing is received twice.
  const [saved, setSaved] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);
  const resolvers = useMemo(
    () => Object.fromEntries(order.lines.map((l) => [l.id, newSerialResolver(l.serialPattern)])),
    [order.lines],
  );

  const read = readReceipt(open, entries);
  const leftToScan = (l: (typeof open)[number]) => {
    const entry = entries[l.id];
    return entry === undefined ? 0 : serialsMissing(l, entry);
  };
  const missing = open.filter((l) => leftToScan(l) > 0);
  const toScan = missing.reduce((sum, l) => sum + leftToScan(l), 0);
  const dateWrong = invoiceDate.text !== '' && invoiceDate.iso === undefined;
  const started = open.filter((l) => {
    const entry = entries[l.id];
    return begun(l.id) || (entry !== undefined && entry.binId !== receivingBin);
  }).length;
  const changes = started + Number(invoiceNo.trim() !== '') + Number(invoiceDate.text !== '');
  const guard = useLeaveGuard(changes > 0 && !saved && waits);

  function setEntry(lineId: string, change: Partial<LineEntry>) {
    setEntries((now) => {
      const entry = now[lineId];
      return entry === undefined ? now : { ...now, [lineId]: { ...entry, ...change } };
    });
  }

  const refusal = post.failure;
  const notAsShown = refusal !== undefined && NOT_AS_SHOWN.has(refusal.error);
  const readAgain = useEffectEvent((attempt: number) => {
    again.load(
      () => getReceiveGoods({ purchaseOrderId: order.id }),
      (now) => {
        setMoved({ ...movedOn(data, now), attempt });
        setData(now);
        setChecked(true);
        setAsking(false);
      },
    );
  });
  const attempt = notAsShown ? refusal.attempt : undefined;
  useEffect(() => {
    if (attempt !== undefined) readAgain(attempt);
  }, [attempt]);

  /** The next line that waits for a serial: its camera on a phone, its box for a handheld scanner. */
  const scan = () => {
    const [line] = missing;
    if (line === undefined) return;
    const box = document.getElementById(boxId('serials', line.id));
    box?.focus();
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    box
      ?.closest('[data-serials]')
      ?.querySelector<HTMLElement>(`button[aria-label="${scanWords('camera')}"]`)
      ?.click();
  };
  const ask = (event: SyntheticEvent) => {
    event.preventDefault();
    if (post.pending || again.pending || saved) return;
    const [first] = read.problems;
    if (first === undefined && !dateWrong) {
      setAsking(true);
      return;
    }
    setChecked(true);
    document
      .getElementById(
        dateWrong || first === undefined ? 'receipt-invoice-date' : boxId(first.box, first.id),
      )
      ?.focus();
  };
  const save = () => {
    if (saved) return;
    post.run(
      {
        purchaseOrderId: order.id,
        seen: { received: data.received },
        vendorInvoiceNo: invoiceNo.trim() === '' ? null : invoiceNo.trim(),
        vendorInvoiceDate: invoiceDate.iso ?? null,
        lines: read.lines,
      },
      (ref: GoodsReceiptRefDto) => {
        setSaved(true);
        toast.success(t('posted', { number: ref.grnNo }));
        router.push(purchaseHref(order.id));
        router.refresh();
      },
    );
  };

  const problemWords = (lineId: string, box: LineProblem['box']) => {
    const found = read.problems.find((p) => p.id === lineId && p.box === box);
    if (found === undefined) return undefined;
    // A count over the order's, or more serials than units, is wrong the moment it stands there.
    const atOnce = found.key === 'over' || found.key === 'allIn' || found.key === 'serialsOver';
    if (!checked && !atOnce) return undefined;
    if (found.key === 'over') return t('over', { over: found.over });
    if (found.key === 'serialsShort' || found.key === 'serialsOver') {
      return t(found.key, { count: found.count });
    }
    return t(found.key);
  };
  const lineOf = (id: string) => open.find((l) => l.id === id);
  const heldBin = (id: string | null) => bins.find((b) => b.id === id)?.kind === 'quarantine';
  const counted = (held: boolean) =>
    byUnit(
      read.lines.flatMap(({ poLineId, qty, binId }) => {
        const line = lineOf(poLineId);
        return line === undefined || heldBin(binId) !== held
          ? []
          : [{ qty, unit: line.purchaseUnit }];
      }),
    )
      .map(([unit, qty]) => qtyWords(qty, unit))
      .join(', ');
  const came = counted(false);
  const held = counted(true);
  const due = read.short.map((s) =>
    t('dueItem', { qty: qtyWords(s.short, lineOf(s.id)?.purchaseUnit ?? 'nos'), item: s.item }),
  );
  const sums = [
    {
      id: 'in',
      label: t('intoStock'),
      value: came !== '' ? came : t(held === '' ? 'nothingYet' : 'nothingSold'),
    },
    ...(held === '' ? [] : [{ id: 'held', label: t('held'), value: held }]),
    {
      id: 'due',
      label: t('stillToCome'),
      value: read.problems.some((p) => p.box === 'qty' && p.key !== 'nothing')
        ? t('countsWrong')
        : due.length === 0
          ? t('allCame')
          : due.map((item) => <p key={item}>{item}</p>),
    },
  ];

  // What the count being saved may count twice: a line of it that somebody else received meanwhile.
  const twice = (moved?.lines ?? []).flatMap((line) =>
    read.lines.some((l) => l.poLineId === line.id) && Number(line.now) > Number(line.was)
      ? [
          t('dueItem', {
            item: line.item,
            qty: qtyWords(line.now, lineOf(line.id)?.purchaseUnit ?? 'nos'),
          }),
        ]
      : [],
  );
  const notice: ChangedFactsProps | undefined =
    moved === undefined
      ? undefined
      : {
          attempt: moved.attempt,
          title: t(waits ? 'moved.title' : `moved.ended.${endedAs(order.state)}`),
          detail: (
            <>
              {moved.receipts.map(({ id, grnNo, reversed, byName, at }) => (
                <span key={id} className="block">
                  {t(
                    reversed
                      ? byName === null
                        ? 'moved.takenBack'
                        : 'moved.takenBackBy'
                      : byName === null
                        ? 'moved.saved'
                        : 'moved.savedBy',
                    { name: byName ?? '', number: grnNo, when: formatDateTime(at) },
                  )}
                </span>
              ))}
              <span className="block">{t(waits ? 'moved.next' : 'moved.nothingWaits')}</span>
            </>
          ),
          wasLabel: t('moved.was'),
          nowLabel: t('moved.now'),
          facts: moved.lines.map(({ id, item, was, now }) => {
            const unit = order.lines.find((l) => l.id === id)?.purchaseUnit ?? 'nos';
            return {
              id,
              label: item,
              values: { was: qtyWords(was, unit), now: qtyWords(now, unit) },
            };
          }),
        };

  return (
    <FormPage
      title={t('title')}
      description={t('intro', { hub: order.hubName })}
      back={{ href: purchaseHref(order.id), label: `${order.poNo}, ${order.vendorName}` }}
      changes={saved || !waits ? 0 : changes}
      save={
        !waits ? (
          <Button asChild>
            <Link href={purchaseHref(order.id)}>{t('moved.openOrder')}</Link>
          </Button>
        ) : toScan > 0 ? (
          <Button ref={mainButton} onClick={scan}>
            <PhotoIcon aria-hidden />
            {t('scan')}
          </Button>
        ) : (
          <Button
            ref={mainButton}
            type="submit"
            form={FORM}
            pending={post.pending || again.pending || saved}
          >
            {t('submit')}
          </Button>
        )
      }
      cancel={
        <Button asChild variant="secondary">
          <Link href={purchaseHref(order.id)}>{common('notNow')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={ask} className="flex flex-col gap-5" noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="receipt-invoice" label={t('invoiceNo')}>
            <Input
              maxLength={40}
              autoComplete="off"
              value={invoiceNo}
              onChange={(event) => {
                setInvoiceNo(event.target.value);
              }}
            />
          </Field>
          <Field
            id="receipt-invoice-date"
            label={t('invoiceDate')}
            helper={t('dateHelper')}
            error={checked && dateWrong ? t('dateWrong') : undefined}
          >
            <DateInput
              onValueChange={(iso, text) => {
                setInvoiceDate({ iso, text });
              }}
            />
          </Field>
        </div>
        <ul className="border-border divide-border @container flex flex-col divide-y border-y">
          {open.map((line) => {
            const entry = entries[line.id];
            if (entry === undefined) return null;
            const left = serialsMissing(line, entry);
            const short = read.short.find((s) => s.id === line.id);
            const toCome = qtyWords(outstanding(line.qty, line.qtyReceived), line.purchaseUnit);
            const partly = plainQty(line.qtyReceived) !== '0';
            return (
              <li
                key={line.id}
                className="grid grid-cols-1 gap-x-6 gap-y-3 py-5 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
              >
                <div className="flex min-w-0 flex-col gap-2">
                  <div>
                    <h2 className="text-body font-medium break-words">{line.itemName}</h2>
                    <p className="text-text-muted break-words">
                      {partly
                        ? t('toCome', { left: toCome, ordered: plainQty(line.qty) })
                        : t('ordered', { ordered: toCome })}
                    </p>
                  </div>
                  <div className="max-w-full min-w-0 @lg:self-start">
                    <Select
                      aria-label={t('bin', { item: line.itemName })}
                      value={entry.binId}
                      onChange={(event) => {
                        setEntry(line.id, { binId: event.target.value });
                      }}
                    >
                      {bins.map((b) => (
                        <option key={b.id} value={b.id}>
                          {t(`binKinds.${b.kind}`, { code: b.code })}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {heldBin(entry.binId) ? <p className="text-text-muted">{t('heldNote')}</p> : null}
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                  <Field
                    id={boxId('qty', line.id)}
                    label={t('qty')}
                    actions={<span className="text-text-muted">{units(line.purchaseUnit)}</span>}
                    helper={
                      entry.qty.trim() === '' || short === undefined
                        ? undefined
                        : t('short', { short: short.short })
                    }
                    error={problemWords(line.id, 'qty')}
                  >
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      value={entry.qty}
                      onChange={(event) => {
                        setEntry(line.id, { qty: event.target.value });
                      }}
                    />
                  </Field>
                  {line.isSerialTracked && (left !== 0 || entry.serials.length > 0) ? (
                    <div data-serials>
                      <ScanField
                        id={boxId('serials', line.id)}
                        label={t('serials')}
                        helper={
                          left > 0
                            ? t('toScan', { count: left })
                            : left === 0
                              ? t('allScanned', { count: entry.serials.length })
                              : ''
                        }
                        error={problemWords(line.id, 'serials')}
                        codes={entry.serials}
                        onCodesChange={(serials) => {
                          setEntry(line.id, { serials });
                        }}
                        resolve={resolvers[line.id] ?? newSerialResolver(null)}
                        {...(left === 0 && entry.qty.trim() === ''
                          ? {}
                          : { expected: entry.serials.length + left })}
                      />
                    </div>
                  ) : null}
                  {/* J8: a DCR panel's certificate number, optional, for every serial of the line. */}
                  {line.isDcr && line.isSerialTracked ? (
                    <ScanField
                      id={`receive-certificate-${line.id}`}
                      label={t('certificate')}
                      helper={t('certificateHelper')}
                      codes={entry.certificate}
                      onCodesChange={(certificate) => {
                        setEntry(line.id, { certificate });
                      }}
                      resolve={certificateResolver}
                      wrongPattern={(code) => t('certificateWrongPattern', { code })}
                      expected={1}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {notice === undefined ? null : <ChangedFacts {...notice} />}
        {again.failure === undefined ? null : <FailureMessage failure={again.failure} />}
        <div className="border-border rounded-lg border p-4">
          <Facts
            items={
              toScan > 0
                ? [
                    ...sums,
                    { id: 'scan', label: t('serialsLeft'), value: String(toScan), numeric: true },
                  ]
                : sums
            }
          />
        </div>
      </form>
      {guard.question}
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('askTitle')}
        detail={
          <>
            {twice.length === 0 ? null : (
              <span className="text-text mb-2 block font-medium">
                {t('askTwice', { what: twice.join(', ') })}
              </span>
            )}
            {came === '' ? null : <span className="block">{t('askIn', { what: came })}</span>}
            {held === '' ? null : <span className="block">{t('askHeld', { what: held })}</span>}
            <span className="block">
              {due.length === 0 ? t('askAll') : t('askDue', { what: due.join(', ') })}
            </span>
          </>
        }
        confirmLabel={t(twice.length === 0 ? 'submit' : 'submitOthers')}
        keepLabel={t('keepCounting')}
        pending={post.pending || again.pending || saved}
        error={notAsShown ? undefined : failureWords(refusal)}
        failed={common('openFailed')}
        returnFocusTo={() => [mainButton.current]}
        onConfirm={save}
      />
    </FormPage>
  );
}
