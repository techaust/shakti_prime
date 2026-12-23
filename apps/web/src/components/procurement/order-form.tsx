'use client';

import type { ItemVendorDto, PurchaseOrderRefDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { getVendor } from '../../actions/procurement';
import { createPurchaseOrder, updatePurchaseOrder } from '../../actions/purchase-orders';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import type { OrderFormAsks } from './order-form-asks';

/** A line as the form keeps it while the person writes. */
export interface DraftLine {
  key: string;
  itemId: string;
  qty: string;
  /** Typed rate; empty keeps the line's rate (on a change) or leaves it for later. */
  rate: string;
  fromQuote: boolean;
}

/** A company the person may write the order for, and whether they enter supplier rates in it. */
export interface OrderCompany {
  id: number;
  name: string;
  canRate: boolean;
}

/** What the form asks about before it throws typed work away. */
type Asking = { kind: 'vendor'; vendorId: string } | { kind: 'leave'; href: string | undefined };

const QTY = /^\d{1,9}(\.\d{1,3})?$/;
const RATE = /^\d{1,10}(\.\d{1,4})?$/;

/**
 * Drafts a purchase order, or changes a draft (docs/03-roadmap-appendix/phase3.md §7.2): the
 * vendor and the hub goods go to, the expected date, notes, and lines of the items the vendor
 * supplies with their quantities in the purchase unit. A person who reads supplier rates types a
 * rate or takes the vendor's current quote; anyone else leaves the rates to one who does. The
 * amounts and the tax are worked out on the server, never here.
 *
 * Nothing is chosen for the person: with several companies or several hubs, each starts empty.
 * Changing the vendor of an order with lines, or leaving a part-filled one, asks first.
 */
export function OrderForm({
  entityId,
  companies,
  orderId,
  vendors,
  hubs,
  canRate: canRateHere,
  initial,
}: {
  /** The order's company; none while the person has still to choose it. */
  entityId?: number;
  /** The companies to choose from, when the top bar shows more than one; none on a draft. */
  companies?: readonly OrderCompany[];
  /** The draft being changed; none for a new order. */
  orderId?: string;
  vendors: readonly { id: string; name: string }[];
  hubs: readonly { id: string; name: string }[];
  /** Whether the person enters supplier rates in `entityId`; `companies` says it for each. */
  canRate: boolean;
  initial?: {
    vendorId: string;
    hubId: string;
    expectedAt: string | null;
    notes: string | null;
    lines: DraftLine[];
  };
}) {
  const t = useTranslations('procurement.orderForm');
  const router = useRouter();
  const create = useCommand(createPurchaseOrder);
  const update = useCommand(updatePurchaseOrder);
  const command = orderId === undefined ? create : update;
  const [vendorId, setVendorId] = useState(initial?.vendorId ?? '');
  const [items, setItems] = useState<ItemVendorDto[]>([]);
  const [lines, setLines] = useState<DraftLine[]>(initial?.lines ?? []);
  const [problem, setProblem] = useState<string | undefined>();
  const vendorItems = useQuery<{ items: ItemVendorDto[] }>();
  const loadItems = vendorItems.load;
  const [companyId, setCompanyId] = useState(entityId === undefined ? '' : String(entityId));
  const canRate =
    companies === undefined
      ? canRateHere
      : (companies.find((c) => String(c.id) === companyId)?.canRate ?? false);
  // The one hub there is, or the draft's own while it is still in use; else the person chooses.
  const onlyHub = hubs.length === 1 && initial === undefined ? hubs[0]?.id : undefined;
  const startHub = hubs.find((h) => h.id === initial?.hubId)?.id ?? onlyHub ?? '';
  const [touched, setTouched] = useState(false);
  // Once saved, Save stays held until the order's sheet opens, so no second draft is made.
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState<Asking | undefined>();
  const [Asks, setAsks] = useState<{ Dialog: typeof OrderFormAsks } | undefined>();
  const vendorSelect = useRef<HTMLSelectElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const addSelect = useRef<HTMLSelectElement>(null);
  const linesHeading = useRef<HTMLHeadingElement>(null);

  // Once something is typed, leaving asks first. The guard and the questions load then, so the page
  // carries neither until there is something to lose.
  useEffect(() => {
    if (!touched) return;
    let stop: (() => void) | undefined;
    let left = false;
    void Promise.all([import('./leave-guard'), import('./order-form-asks')]).then(
      ([guard, asks]) => {
        if (left) return;
        setAsks({ Dialog: asks.OrderFormAsks });
        stop = guard.guardLeaving((href) => {
          setAsking({ kind: 'leave', href });
        });
      },
    );
    return () => {
      left = true;
      stop?.();
    };
  }, [touched]);

  // The items the chosen vendor supplies (U1's links), the only ones an order of it lists.
  useEffect(() => {
    if (vendorId === '') return;
    loadItems(
      () => getVendor({ vendorId }),
      (sheet) => {
        setItems(sheet.items);
      },
    );
  }, [vendorId, loadItems]);

  const itemName = (id: string) => {
    const found = items.find((i) => i.itemId === id);
    return found === undefined ? '' : `${found.itemName} (${found.sku})`;
  };

  function setLine(key: string, change: Partial<DraftLine>) {
    setLines((current) => current.map((l) => (l.key === key ? { ...l, ...change } : l)));
  }

  function addLine(itemId: string) {
    if (itemId === '' || lines.some((l) => l.itemId === itemId)) return;
    setLines((current) => [
      ...current,
      { key: crypto.randomUUID(), itemId, qty: '1', rate: '', fromQuote: false },
    ]);
  }

  function chooseVendor(id: string) {
    if (id === vendorId) return;
    if (lines.length > 0) setAsking({ kind: 'vendor', vendorId: id });
    else changeVendor(id);
  }

  /** Each vendor supplies its own items, so the lines go with the vendor. */
  function changeVendor(id: string) {
    setVendorId(id);
    setLines([]);
  }

  function leave(href: string | undefined) {
    setTouched(false);
    if (href === undefined) router.back();
    else router.push(href);
  }

  /** Takes a line off, the keyboard going to the next line's Remove, or to adding another item. */
  function removeLine(key: string, button: HTMLButtonElement) {
    const row = button.closest('li');
    const near = row?.nextElementSibling ?? row?.previousElementSibling;
    (near?.querySelector('button') ?? addSelect.current ?? linesHeading.current)?.focus();
    setTouched(true);
    setProblem(undefined);
    setLines((current) => current.filter((l) => l.key !== key));
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (companies !== undefined && companyId === '') {
      setProblem(t('companyMissing'));
      return;
    }
    if (vendorId === '') {
      setProblem(t('vendorMissing'));
      return;
    }
    if (formText(data, 'hubId') === '') {
      setProblem(t('hubMissing'));
      return;
    }
    if (lines.length === 0) {
      setProblem(t('linesMissing'));
      return;
    }
    if (lines.some((l) => !QTY.test(l.qty.trim()) || Number(l.qty) <= 0)) {
      setProblem(t('qtyWrong'));
      return;
    }
    if (canRate && lines.some((l) => l.rate.trim() !== '' && !RATE.test(l.rate.trim()))) {
      setProblem(t('rateWrong'));
      return;
    }
    setProblem(undefined);
    const expected = formText(data, 'expectedAt');
    const notes = formText(data, 'notes');
    const payloadLines = lines.map((l) => ({
      itemId: l.itemId,
      qty: l.qty.trim(),
      ...(canRate && l.fromQuote ? { rateFromQuote: true } : {}),
      ...(canRate && !l.fromQuote && l.rate.trim() !== '' ? { rate: l.rate.trim() } : {}),
    }));
    const done = (ref: PurchaseOrderRefDto) => {
      setTouched(false);
      setSaved(true);
      toast.success(
        orderId === undefined
          ? t('created', { number: ref.poNo })
          : t('saved', { number: ref.poNo }),
      );
      router.push(`/procurement/orders/${ref.id}` as Route);
    };
    if (orderId === undefined) {
      create.run(
        {
          // One company in the top bar is the order's, whatever was chosen before it was narrowed.
          entityId: companies === undefined ? entityId : Number(companyId),
          vendorId,
          deliverToWarehouseId: formText(data, 'hubId'),
          expectedAt: expected === '' ? null : expected,
          notes: notes === '' ? null : notes,
          lines: payloadLines,
        },
        done,
      );
    } else {
      update.run(
        {
          purchaseOrderId: orderId,
          deliverToWarehouseId: formText(data, 'hubId'),
          expectedAt: expected === '' ? null : expected,
          notes: notes === '' ? null : notes,
          lines: payloadLines,
        },
        done,
      );
    }
  }

  return (
    <form
      onSubmit={submit}
      onChange={() => {
        setTouched(true);
        // What was asked for may be put right by this change; saving says what is still missing.
        setProblem(undefined);
      }}
      className="flex max-w-4xl flex-col gap-5"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {companies === undefined ? null : (
          <Field id="order-company" label={t('company')}>
            <Select
              name="entityId"
              required
              value={companyId}
              onChange={(e) => {
                setCompanyId(e.target.value);
              }}
            >
              <option value="">{t('chooseCompany')}</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field id="order-vendor" label={t('vendor')}>
          <Select
            ref={vendorSelect}
            name="vendorId"
            required
            value={vendorId}
            disabled={orderId !== undefined}
            onChange={(e) => {
              chooseVendor(e.target.value);
            }}
          >
            <option value="">{t('chooseVendor')}</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="order-hub" label={t('hub')}>
          <Select name="hubId" required defaultValue={startHub}>
            {onlyHub === undefined ? <option value="">{t('chooseHub')}</option> : null}
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="order-expected" label={t('expected')} helper={t('expectedHelper')}>
          <DateInput
            name="expectedAt"
            {...(initial?.expectedAt ? { defaultValue: initial.expectedAt } : {})}
          />
        </Field>
        <Field id="order-notes" label={t('notes')}>
          <Textarea name="notes" maxLength={1000} rows={2} defaultValue={initial?.notes ?? ''} />
        </Field>
      </div>

      <section aria-labelledby="order-lines" className="flex flex-col gap-3">
        <h2 id="order-lines" ref={linesHeading} tabIndex={-1} className="text-h3">
          {t('lines')}
        </h2>
        {vendorId === '' ? (
          <p className="text-text-muted text-sm">{t('vendorFirst')}</p>
        ) : items.length === 0 && !vendorItems.pending ? (
          <p className="text-text-muted text-sm">{t('noItems')}</p>
        ) : (
          <Field id="order-add-item" label={t('addItem')}>
            <Select
              ref={addSelect}
              value=""
              onChange={(e) => {
                addLine(e.target.value);
              }}
            >
              <option value="">{t('chooseItem')}</option>
              {items
                .filter((i) => !lines.some((l) => l.itemId === i.itemId))
                .map((i) => (
                  <option key={i.itemId} value={i.itemId}>
                    {`${i.itemName} (${i.sku})`}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <ul className="flex flex-col gap-3">
          {lines.map((line, index) => (
            <li
              key={line.key}
              className="border-border grid gap-3 rounded-lg border p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
            >
              <p className="self-center font-medium">
                {itemName(line.itemId) || t('lineItem', { n: index + 1 })}
              </p>
              <Field id={`line-qty-${line.key}`} label={t('qty')}>
                <Input
                  inputMode="decimal"
                  value={line.qty}
                  onChange={(e) => {
                    setLine(line.key, { qty: e.target.value });
                  }}
                />
              </Field>
              {canRate ? (
                <Field
                  id={`line-rate-${line.key}`}
                  label={t('rate')}
                  helper={
                    line.fromQuote
                      ? t('rateFromQuote')
                      : orderId === undefined
                        ? undefined
                        : t('rateKept')
                  }
                >
                  <Input
                    inputMode="decimal"
                    value={line.rate}
                    disabled={line.fromQuote}
                    onChange={(e) => {
                      setLine(line.key, { rate: e.target.value });
                    }}
                  />
                </Field>
              ) : (
                <p className="text-text-muted self-center text-sm">{t('rateLater')}</p>
              )}
              <div className="flex flex-col justify-center gap-1">
                {canRate ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={line.fromQuote}
                      onChange={(e) => {
                        setLine(line.key, { fromQuote: e.target.checked, rate: '' });
                      }}
                    />
                    {t('useQuote')}
                  </label>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    removeLine(line.key, e.currentTarget);
                  }}
                  aria-label={t('removeLine', { item: itemName(line.itemId) })}
                >
                  {t('remove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {problem === undefined ? null : (
        <p role="alert" className="text-danger text-sm">
          {problem}
        </p>
      )}
      {command.failure === undefined ? null : <FailureMessage failure={command.failure} />}
      <div className="flex gap-2">
        <Button type="submit" pending={command.pending || saved}>
          {orderId === undefined ? t('createSubmit') : t('saveSubmit')}
        </Button>
        <Button
          ref={backButton}
          variant="secondary"
          onClick={() => {
            if (touched) setAsking({ kind: 'leave', href: undefined });
            else router.back();
          }}
        >
          {t('back')}
        </Button>
      </div>
      {asking === undefined || Asks === undefined ? null : (
        <Asks.Dialog
          kind={asking.kind}
          lineCount={lines.length}
          returnFocusTo={() => [
            asking.kind === 'vendor' ? vendorSelect.current : backButton.current,
          ]}
          onYes={() => {
            setAsking(undefined);
            if (asking.kind === 'vendor') changeVendor(asking.vendorId);
            else leave(asking.href);
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </form>
  );
}
