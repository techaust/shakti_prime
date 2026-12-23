'use client';

import type { GoodsReceiptRefDto, ReceiveGoodsDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  toast,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { postGoodsReceipt } from '../../actions/purchase-orders';
import { outstanding, plainQty, unitsToScan } from '../../screens/purchase-orders';
import {
  readReceipt,
  type LineEntry,
  type ReceiptLine,
  type ReceiptProblem,
  type ShortLine,
} from '../../screens/receive-goods';
import { ScanField } from '../../screens/scan/scan-field';
import { newSerialResolver } from '../../screens/scan/scan-state';
import { DCR_CERTIFICATE_PATTERN } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** A receipt read from the form, waiting for the person to accept what is short. */
interface Checked {
  receipt: {
    purchaseOrderId: string;
    vendorInvoiceNo: string | null;
    vendorInvoiceDate: string | null;
    lines: ReceiptLine[];
  };
  short: ShortLine[];
}

// J8: a certificate number is checked against its shape as it is scanned or typed.
const certificateResolver = newSerialResolver(DCR_CERTIFICATE_PATTERN);

/**
 * Receive goods against a sent purchase order (docs/03-roadmap-appendix/phase3.md §7.2, INV-04):
 * line by line, the quantity in the purchase unit and the bin (the hub's receiving bin unless
 * another is chosen); every serial of a tracked item scanned with a handheld scanner or the
 * camera, or typed, until the count matches. The count starts empty with what is still to come
 * beside it, and a receipt that is short says so before it is saved. No rate is on this screen:
 * the receipt takes the order's rate on the server.
 */
export function ReceiveScreen({ data }: { data: ReceiveGoodsDto }) {
  const t = useTranslations('procurement.receive');
  const units = useTranslations('procurement.units');
  const common = useTranslations('common');
  const router = useRouter();
  const post = useCommand(postGoodsReceipt);
  const { order, bins } = data;
  const open = order.lines.filter((l) => outstanding(l.qty, l.qtyReceived) !== '0');
  const receivingBin = bins.find((b) => b.kind === 'receiving')?.id ?? bins[0]?.id ?? '';
  const [entries, setEntries] = useState<Record<string, LineEntry>>(() =>
    Object.fromEntries(
      open.map((l) => [
        l.id,
        {
          qty: '',
          binId: receivingBin,
          serials: [],
          certificate: [],
        },
      ]),
    ),
  );
  const [problem, setProblem] = useState<ReceiptProblem | undefined>();
  const [checked, setChecked] = useState<Checked | undefined>();
  const saveButton = useRef<HTMLButtonElement>(null);
  // Once saved, the buttons stay held until the order's sheet opens, so nothing is received twice.
  const [saved, setSaved] = useState(false);
  const resolvers = useMemo(
    () => Object.fromEntries(order.lines.map((l) => [l.id, newSerialResolver(l.serialPattern)])),
    [order.lines],
  );

  function setEntry(lineId: string, change: Partial<LineEntry>) {
    setEntries((current) => {
      const entry = current[lineId];
      return entry === undefined ? current : { ...current, [lineId]: { ...entry, ...change } };
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = readReceipt(open, entries);
    setProblem(read.ok ? undefined : read.problem);
    if (!read.ok) return;
    const invoiceNo = formText(data, 'vendorInvoiceNo');
    const invoiceDate = formText(data, 'vendorInvoiceDate');
    const receipt = {
      purchaseOrderId: order.id,
      vendorInvoiceNo: invoiceNo === '' ? null : invoiceNo,
      vendorInvoiceDate: invoiceDate === '' ? null : invoiceDate,
      lines: read.lines,
    };
    if (read.short.length > 0) setChecked({ receipt, short: read.short });
    else save(receipt);
  }

  function save(receipt: Checked['receipt']) {
    if (saved) return;
    post.run(receipt, (ref: GoodsReceiptRefDto) => {
      setSaved(true);
      toast.success(t('posted', { number: ref.grnNo }));
      router.push(`/procurement/orders/${order.id}` as Route);
      router.refresh();
    });
  }

  const problemText =
    problem === undefined
      ? undefined
      : problem.key === 'over'
        ? t('over', { item: problem.item, over: problem.over })
        : problem.key === 'nothing'
          ? t('nothing')
          : t(problem.key, { item: problem.item });

  return (
    <form onSubmit={submit} className="flex max-w-4xl flex-col gap-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="receipt-invoice" label={t('invoiceNo')}>
          <Input name="vendorInvoiceNo" maxLength={40} autoComplete="off" />
        </Field>
        <Field id="receipt-invoice-date" label={t('invoiceDate')}>
          <DateInput name="vendorInvoiceDate" />
        </Field>
      </div>
      <ul className="flex flex-col gap-4">
        {open.map((line) => {
          const entry = entries[line.id];
          if (entry === undefined) return null;
          const count = unitsToScan(entry.qty, line.unitFactor);
          return (
            <li key={line.id} className="border-border flex flex-col gap-3 rounded-lg border p-4">
              <div>
                <p className="font-medium">{line.itemName}</p>
                <p className="text-text-muted text-sm">
                  {t('lineFacts', {
                    sku: line.sku,
                    ordered: plainQty(line.qty),
                    received: plainQty(line.qtyReceived),
                    unit: units(line.purchaseUnit),
                  })}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  id={`receive-qty-${line.id}`}
                  label={t('qty', { unit: units(line.purchaseUnit) })}
                  helper={t('toCome', {
                    left: outstanding(line.qty, line.qtyReceived),
                    ordered: plainQty(line.qty),
                  })}
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    value={entry.qty}
                    onChange={(e) => {
                      setEntry(line.id, { qty: e.target.value });
                    }}
                  />
                </Field>
                <Field id={`receive-bin-${line.id}`} label={t('bin')}>
                  <Select
                    value={entry.binId}
                    onChange={(e) => {
                      setEntry(line.id, { binId: e.target.value });
                    }}
                  >
                    {bins.map((b) => (
                      <option key={b.id} value={b.id}>
                        {t(`binKinds.${b.kind}`, { code: b.code })}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {line.isSerialTracked ? (
                <ScanField
                  id={`receive-serials-${line.id}`}
                  label={t('serials')}
                  helper={
                    entry.qty.trim() === ''
                      ? t('countFirst')
                      : count === undefined
                        ? t('wholeUnits')
                        : t('serialsHelper', { count })
                  }
                  codes={entry.serials}
                  onCodesChange={(serials) => {
                    setEntry(line.id, { serials });
                  }}
                  resolve={resolvers[line.id] ?? newSerialResolver(null)}
                  {...(count === undefined ? {} : { expected: count })}
                />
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
            </li>
          );
        })}
      </ul>
      {problemText === undefined ? null : (
        <p role="alert" className="text-danger text-sm">
          {problemText}
        </p>
      )}
      {post.failure === undefined || checked !== undefined ? null : (
        <FailureMessage failure={post.failure} />
      )}
      <div className="flex gap-2">
        <Button ref={saveButton} type="submit" pending={post.pending || saved}>
          {t('submit')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            router.back();
          }}
        >
          {t('back')}
        </Button>
      </div>
      {checked === undefined ? null : (
        <Dialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setChecked(undefined);
          }}
        >
          <DialogContent closeLabel={common('close')} returnFocusTo={() => [saveButton.current]}>
            <DialogHeader>
              <DialogTitle>{t('shortTitle')}</DialogTitle>
              <DialogDescription>{t('shortIntro')}</DialogDescription>
            </DialogHeader>
            <ul className="flex flex-col gap-1 text-sm">
              {checked.short.map((s) => (
                <li key={s.id}>
                  {t('shortLine', {
                    item: s.item,
                    came: s.came,
                    expected: s.expected,
                    short: s.short,
                  })}
                </li>
              ))}
            </ul>
            {post.failure === undefined ? null : <FailureMessage failure={post.failure} />}
            <DialogFooter>
              <Button
                variant="secondary"
                onClick={() => {
                  setChecked(undefined);
                }}
              >
                {common('notNow')}
              </Button>
              <Button
                pending={post.pending || saved}
                onClick={() => {
                  save(checked.receipt);
                }}
              >
                {t('submit')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </form>
  );
}
