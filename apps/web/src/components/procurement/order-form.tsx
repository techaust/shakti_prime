'use client';

import type {
  ItemVendorDto,
  PurchaseOrderRefDto,
  VendorDto,
  VendorQuoteDto,
  VendorSheetDto,
  VendorSheetWithQuotesDto,
} from '@shakti/contracts';
import { Button, DateInput, Field, Select, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
  type ComponentProps,
} from 'react';
import { getVendor } from '../../actions/procurement';
import { createPurchaseOrder, updatePurchaseOrder } from '../../actions/purchase-orders';
import {
  changedLines,
  lineBox,
  lineProblems,
  linesToSend,
  quotesFor,
  type DraftLine,
} from '../../screens/order-draft';
import type { DraftBoxes, SavedDraft } from '../../screens/order-moved';
import { purchaseHref } from '../../screens/buying-links';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

/** A company the person may write the order for, and whether they enter supplier rates in it. */
export interface OrderCompany {
  id: number;
  name: string;
  canRate: boolean;
}

/** The vendor's page as the form reads it: its items and, for a reader of rates, its quotes. */
export type VendorSheet = VendorSheetDto | VendorSheetWithQuotesDto;

const FORM = 'purchase-order-form';
const quotesOf = (sheet: VendorSheet | undefined): readonly VendorQuoteDto[] =>
  sheet !== undefined && 'quotes' in sheet ? sheet.quotes : [];
const lineOf = (item: ItemVendorDto): DraftLine => ({
  itemId: item.itemId,
  name: item.itemName,
  sku: item.sku,
  unit: item.unit,
  qty: '',
});

// What a new order starts with, and the items once a vendor is known, come when they are needed.
// `lazy` alone, since Next.js's `dynamic` weighs more here than the smaller parts it would fetch.
const OrderStart = lazy(() => import('./order-start').then((m) => ({ default: m.OrderStart })));
const OrderItems = lazy(() => import('./order-lines').then((m) => ({ default: m.OrderItems })));

/**
 * Drafts a purchase order, or changes a draft (docs/03-roadmap-appendix/phase3.md §7.2): the vendor
 * by search, the hub the goods go to, the day they are expected, and the items the vendor supplies
 * with their quantities in the unit they are bought in. A person who reads supplier rates types each
 * rate or takes the vendor's quote; anyone else sees no box and no word of it.
 * The amounts and the tax are worked out on the server when the draft is saved, never here.
 *
 * Nothing is chosen for the person: with several companies or several hubs, each starts empty. What
 * is wrong is said under its own box. Another vendor takes the items with it, so that asks first, as
 * does leaving what is not saved.
 *
 * A draft a colleague changed while it was open here is not saved over: what they changed is told
 * above the buttons, the boxes nobody wrote in follow it, and the next press is of what is shown.
 */
export function OrderForm({
  title,
  description,
  back,
  entityId,
  companies,
  sheet: startSheet,
  itemId: wanted,
  hubs,
  canRate: canRateHere,
  draft: opened,
}: {
  title: string;
  description?: string | undefined;
  back: NonNullable<ComponentProps<typeof FormPage>['back']>;
  /** The order's company; none while the person has still to choose it. */
  entityId?: number | undefined;
  /** The companies to choose from, when the top bar shows more than one; none on a draft. */
  companies?: readonly OrderCompany[] | undefined;
  /** The vendor the form starts with. */
  sheet?: VendorSheet | undefined;
  /** An item the person came to order, added once a vendor that supplies it is chosen. */
  itemId?: string | undefined;
  hubs: readonly { id: string; name: string }[];
  /** Whether the person enters supplier rates in `entityId`; `companies` says it for each. */
  canRate: boolean;
  draft?: SavedDraft | undefined;
}) {
  const t = useTranslations('procurement.orderForm');
  const common = useTranslations('common');
  const router = useRouter();
  // The draft as it was last read: as the form opened with it, or as a refused press was told.
  const [draft, setDraft] = useState(opened);
  /** What a colleague changed meanwhile; null while it is being read. */
  const [told, setTold] = useState<ReactNode>();
  const command = useCommand<PurchaseOrderRefDto>(
    draft === undefined ? createPurchaseOrder : updatePurchaseOrder,
  );
  const reading = useQuery<VendorSheet>();

  const wantedLine = (from: VendorSheet | undefined): DraftLine[] => {
    const item = from?.items.find((i) => i.itemId === wanted);
    return item === undefined ? [] : [lineOf(item)];
  };
  const [companyId, setCompanyId] = useState(entityId);
  const [vendor, setVendor] = useState<Pick<VendorDto, 'id' | 'name'> | undefined>(
    draft?.vendor ?? startSheet?.vendor,
  );
  const [sheet, setSheet] = useState(startSheet);
  // The one hub there is, or the draft's own while it is still in use; else the person chooses.
  const onlyHub = hubs.length === 1 && draft === undefined ? hubs[0]?.id : undefined;
  const startHub = hubs.find((h) => h.id === draft?.hubId)?.id ?? onlyHub ?? '';
  const [boxes, setBoxes] = useState<DraftBoxes>(() => {
    const day = draft?.expectedAt ?? undefined;
    return {
      hubId: startHub,
      expected: { iso: day, text: '', from: day },
      notes: draft?.notes ?? '',
      lines: draft?.lines ?? wantedLine(startSheet),
    };
  });
  const { hubId, expected, notes, lines } = boxes;
  const [firstLines] = useState(lines);
  const write = (change: Partial<DraftBoxes>) => {
    setBoxes((now) => ({ ...now, ...change }));
  };
  const setLines = (change: (now: DraftLine[]) => DraftLine[]) => {
    setBoxes((now) => ({ ...now, lines: change(now.lines) }));
  };
  // What is wrong is said once Save was pressed, and goes from a box as soon as it is put right.
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(false);
  // What takes the keyboard's place once it is drawn, as a line that was added does.
  const next = useRef<string | undefined>(undefined);
  const takeFocus = () => {
    const place = next.current === undefined ? null : document.getElementById(next.current);
    // A part whose code is still on its way asks again once it stands (`onShown`).
    if (place === null) return;
    place.focus();
    next.current = undefined;
  };
  useEffect(takeFocus);

  const canRate = companies?.find((c) => c.id === companyId)?.canRate ?? canRateHere;
  const quotesOfLine = (itemId: string) => quotesFor(quotesOf(sheet), itemId, companyId);
  // A page that came without the vendor's items could not read them; the person may try again.
  const unread =
    sheet !== undefined || reading.pending
      ? undefined
      : (reading.failure ?? (draft === undefined ? undefined : { error: 'internal', attempt: 0 }));
  const changes =
    Number(companyId !== entityId) +
    Number(vendor?.id !== (draft?.vendor ?? startSheet?.vendor)?.id) +
    Number(hubId !== startHub) +
    Number(
      expected.iso !== (draft?.expectedAt ?? undefined) ||
        (expected.text !== '' && expected.iso === undefined),
    ) +
    Number(notes !== (draft?.notes ?? '')) +
    changedLines(draft?.lines ?? firstLines, lines);
  const guard = useLeaveGuard(changes > 0 && !saved);
  const { fieldError, formFailure } = useFieldFailure(command.failure, [
    'vendorId',
    'deliverToWarehouseId',
    'expectedAt',
    'notes',
  ]);

  /** What is missing or wrong, by the box it is wrong in, in the order of the page. */
  const problems: { box: string; says: ReactNode }[] = [
    ...(companies !== undefined && companyId === undefined
      ? [{ box: 'order-company', says: t('companyMissing') }]
      : []),
    ...(vendor === undefined ? [{ box: 'order-vendor', says: t('vendorMissing') }] : []),
    ...(hubId === '' ? [{ box: 'order-hub', says: t('hubMissing') }] : []),
    ...(expected.text !== '' && expected.iso === undefined
      ? [{ box: 'order-expected', says: t('expectedWrong') }]
      : []),
    ...lines.flatMap((line) => {
      const wrong = lineProblems(line, canRate, quotesOfLine(line.itemId));
      return [
        ...(wrong.qty === undefined
          ? []
          : [{ box: lineBox('qty', line.itemId), says: t(wrong.qty) }]),
        ...(wrong.rate === undefined
          ? []
          : [{ box: lineBox('rate', line.itemId), says: t(wrong.rate) }]),
      ];
    }),
    ...(vendor !== undefined && lines.length === 0
      ? [{ box: 'order-add-item', says: t('linesMissing') }]
      : []),
  ];
  const wrongIn = (box: string) =>
    checked ? problems.find((problem) => problem.box === box)?.says : undefined;

  const readVendor = (chosen: { id: string; name: string }) => {
    reading.load(
      () => getVendor({ vendorId: chosen.id }),
      (answer) => {
        setSheet(answer);
        setLines((now) => (now.length === 0 ? wantedLine(answer) : now));
      },
    );
  };
  const chooseVendor = (chosen: { id: string; name: string }) => {
    setVendor(chosen);
    next.current = 'order-change-vendor';
    readVendor(chosen);
  };
  /** Each vendor supplies its own items, so the lines go with the vendor. */
  const dropVendor = () => {
    setVendor(undefined);
    setSheet(undefined);
    write({ lines: [] });
    next.current = 'order-vendor';
  };
  const setLine = (itemId: string, change: Partial<DraftLine>) => {
    setLines((now) => now.map((l) => (l.itemId === itemId ? { ...l, ...change } : l)));
  };
  /** Takes a line off, the keyboard going to the next line's Remove, or to adding another item. */
  const removeLine = (itemId: string) => {
    const at = lines.findIndex((l) => l.itemId === itemId);
    const near = lines[at + 1] ?? lines[at - 1];
    next.current = near === undefined ? 'order-add-item' : `line-remove-${near.itemId}`;
    write({ lines: lines.filter((l) => l.itemId !== itemId) });
  };

  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    if (command.pending || told === null || saved) return;
    const [first] = problems;
    if (first !== undefined) {
      setChecked(true);
      const box = document.getElementById(first.box);
      (box?.matches('input, select, textarea') === false
        ? box.querySelector<HTMLElement>('input')
        : box
      )?.focus();
      return;
    }
    const order = {
      deliverToWarehouseId: hubId,
      expectedAt: expected.iso ?? null,
      notes: notes.trim() === '' ? null : notes.trim(),
      lines: linesToSend(lines, canRate),
    };
    command.run(
      draft === undefined
        ? { entityId: companyId, vendorId: vendor?.id, ...order }
        : { purchaseOrderId: draft.id, ...order, seen: draft.seen },
      (ref) => {
        setSaved(true);
        toast.success(t(draft === undefined ? 'created' : 'saved', { number: ref.poNo }));
        router.push(purchaseHref(ref.id));
      },
      {
        onFailed: (failure) => {
          if (failure.asRead !== undefined && draft !== undefined) {
            setTold(null);
            // Fetched only now, since a draft is seldom changed by two people at once.
            void import('./order-moved')
              .then((part) => part.readMoved(draft, hubs, failure))
              .then(
                (moved) => {
                  setTold(moved.told);
                  setDraft(moved.now);
                  setBoxes(moved.follow);
                },
                () => {
                  setTold(undefined);
                },
              );
            return;
          }
          // A quote that was taken has ended or gone since: read again, so that its line says so.
          if (failure.error !== 'po_quote_missing' || vendor === undefined) return;
          setChecked(true);
          readVendor(vendor);
        },
      },
    );
  };

  return (
    <FormPage
      title={title}
      description={description}
      back={back}
      changes={saved ? 0 : changes}
      save={
        <Button type="submit" form={FORM} pending={command.pending || told === null}>
          {t(draft === undefined ? 'createSubmit' : 'saveSubmit')}
        </Button>
      }
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{common('notNow')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={save} className="flex flex-col gap-5" noValidate>
        {draft !== undefined ? null : (
          <Suspense>
            <OrderStart
              companies={companies}
              companyId={companyId}
              onCompany={setCompanyId}
              vendor={vendor}
              lines={lines.length}
              onVendor={chooseVendor}
              onAnotherVendor={dropVendor}
              wrongIn={wrongIn}
              refused={fieldError('vendorId')}
              onShown={takeFocus}
            />
          </Suspense>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="order-hub"
            label={t('hub')}
            error={wrongIn('order-hub') ?? fieldError('deliverToWarehouseId')}
          >
            <Select
              name="hubId"
              value={hubId}
              onChange={(event) => {
                write({ hubId: event.target.value });
              }}
            >
              {onlyHub === undefined ? <option value="">{t('chooseHub')}</option> : null}
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="order-expected"
            label={t('expected')}
            helper={t('expectedHelper')}
            error={wrongIn('order-expected') ?? fieldError('expectedAt')}
          >
            <DateInput
              key={expected.from}
              {...(expected.from === undefined ? {} : { defaultValue: expected.from })}
              onValueChange={(iso, text) => {
                write({ expected: { iso, text, from: expected.from } });
              }}
            />
          </Field>
        </div>

        <section aria-labelledby="order-lines" className="flex flex-col gap-3">
          <h2 id="order-lines" className="text-h3">
            {t('lines')}
          </h2>
          {vendor === undefined ? (
            <p className="text-text-muted">{t('vendorFirst')}</p>
          ) : (
            <Suspense>
              <OrderItems
                vendorId={vendor.id}
                items={sheet?.items}
                unread={unread}
                onReadAgain={() => {
                  readVendor(vendor);
                }}
                lines={lines}
                canRate={canRate}
                quoteOf={(itemId) => quotesOfLine(itemId)[0]}
                quotes={quotesOf(sheet)}
                entityId={companyId}
                wrongIn={wrongIn}
                onAdd={(item) => {
                  setLines((now) => [...now, lineOf(item)]);
                  next.current = lineBox('qty', item.itemId);
                }}
                onChange={setLine}
                onRemove={removeLine}
                onShown={takeFocus}
              />
            </Suspense>
          )}
        </section>

        <Field
          id="order-notes"
          label={t('notes')}
          helper={t('notesHelper')}
          error={fieldError('notes')}
        >
          <Textarea
            maxLength={1000}
            rows={3}
            value={notes}
            onChange={(event) => {
              write({ notes: event.target.value });
            }}
          />
        </Field>
        {told}
        {told !== undefined && command.failure?.asRead !== undefined ? null : (
          <FailureMessage failure={formFailure} />
        )}
      </form>
      {guard.question}
    </FormPage>
  );
}
