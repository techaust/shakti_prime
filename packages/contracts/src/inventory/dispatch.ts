import { z } from 'zod';
import { ItemUnitSchema } from '../catalogue/enums';
import { PhoneInputSchema } from '../crm/phone';
import { EntityIdSchema, IdSchema } from '../ids';
import type { DispatchGateRefusal } from './dcr';
import { SerialNoSchema, StockQtySchema } from './stock';

/**
 * Dispatch, challans and the e-way bill gate (D2, docs/03-roadmap-appendix/phase3.md §8.1). Each
 * value list equals the database check of the same name (`enum-sync.test.ts`). No input or DTO
 * here carries a cost: a transfer's consignment value is a cost, which the dispatch reads show
 * only with `finance.cost.read`.
 */

/** A delivery to the order's customer, the customer collecting at the hub, or a hub-to-hub move. */
export const DISPATCH_KINDS = ['delivery', 'collect', 'transfer'] as const;
export const DispatchKindSchema = z.enum(DISPATCH_KINDS);
export type DispatchKind = z.infer<typeof DispatchKindSchema>;

/** The states of a dispatch (the `dispatch` machine). */
export const DISPATCH_STATES = ['draft', 'ready', 'in_transit', 'delivered', 'cancelled'] as const;
export const DispatchStateSchema = z.enum(DISPATCH_STATES);
export type DispatchState = z.infer<typeof DispatchStateSchema>;

/** What an e-way bill was generated against: the tax invoice, or the delivery challan. */
export const EWAY_LINKED_REF_TYPES = ['invoice', 'challan'] as const;
export const EwayLinkedRefTypeSchema = z.enum(EWAY_LINKED_REF_TYPES);
export type EwayLinkedRefType = z.infer<typeof EwayLinkedRefTypeSchema>;

/** The e-way bill watch's alert stages: lapsing within the warning hours, and lapsed. */
export const EWAY_ALERT_STAGES = ['lapsing', 'lapsed'] as const;
export const EwayAlertStageSchema = z.enum(EWAY_ALERT_STAGES);
export type EwayAlertStage = z.infer<typeof EwayAlertStageSchema>;

/** The refusals of the dispatch definers, each a catalogue reason. */
export const DISPATCH_REFUSALS = [
  'dispatch_missing',
  'dispatch_order_missing',
  'dispatch_order_not_open',
  'dispatch_hub_missing',
  'dispatch_receiving_bin_missing',
  'dispatch_transit_bin_missing',
  'dispatch_transfer_same_hub',
  'dispatch_already_open',
  'dispatch_nothing_reserved',
  'dispatch_line_invalid',
  'dispatch_line_missing',
  'dispatch_pick_shape',
  'dispatch_pick_exceeds',
  'dispatch_pick_unreserved',
  'dispatch_serial_repeated',
  'dispatch_serial_not_reserved',
  'dispatch_serial_not_in_hub',
  'dispatch_nothing_picked',
  'dispatch_package_lines',
  'dispatch_transition_not_allowed',
  'eway_bill_required',
  'eway_bill_not_yet_valid',
  'eway_bill_expired',
  'eway_bill_taken',
  'dispatch_transfer_uncosted',
  'vehicle_required',
  'payment_milestone_open',
  'arrival_photo_missing',
  'stock_dispatch_only',
  // F3: the field engineer records the arrival of a delivery only, never a transfer or a collection.
  'dispatch_arrive_delivery_only',
] as const;
export type DispatchRefusal = (typeof DISPATCH_REFUSALS)[number];

/**
 * An Indian vehicle registration as people type it (`MH 15 AB 1234`, `22BH1234AA`): spaces,
 * dots and dashes dropped, in capitals, 4 to 12 letters and digits.
 */
export const VehicleNoSchema = z
  .string()
  .trim()
  .max(20)
  .transform((value) => value.replace(/[\s.-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9]{4,12}$/));

/** An e-way bill number: twelve digits, spaces as typed dropped. */
export const EwayBillNoSchema = z
  .string()
  .trim()
  .max(20)
  .transform((value) => value.replace(/\s/g, ''))
  .pipe(z.string().regex(/^[0-9]{12}$/));

const Reason = z.string().trim().min(3).max(300);
const DriverName = z.string().trim().min(1).max(120);

/** The vehicle and its driver, each optional; given ones are kept on the dispatch. */
const vehicleFields = {
  vehicleNo: VehicleNoSchema.optional(),
  driverName: DriverName.optional(),
  driverPhone: PhoneInputSchema.optional(),
};

/** A delivery to, or a collection by, the order's customer from one hub's reserved stock. */
const CreateOrderDispatch = z
  .object({
    entityId: EntityIdSchema,
    kind: z.enum(['delivery', 'collect']),
    salesOrderId: IdSchema,
    hubId: IdSchema,
  })
  .strict();

/** A move of items between two hubs, through the transit hub. */
const CreateTransfer = z
  .object({
    entityId: EntityIdSchema,
    kind: z.literal('transfer'),
    hubId: IdSchema,
    toHubId: IdSchema,
    lines: z
      .array(z.object({ itemId: IdSchema, qty: StockQtySchema }).strict())
      .min(1)
      .max(200)
      .refine((list) => new Set(list.map((l) => l.itemId)).size === list.length, {
        error: 'each item once',
      }),
  })
  .strict();

export const CreateDispatchInput = z.discriminatedUnion('kind', [
  CreateOrderDispatch,
  CreateTransfer,
]);
export type CreateDispatchInput = z.input<typeof CreateDispatchInput>;

/** Pick part or all of a line: a quantity of an untracked item, or a tracked item's serials. */
export const PickDispatchInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    lineId: IdSchema,
    qty: StockQtySchema.optional(),
    serialNos: z
      .array(SerialNoSchema)
      .min(1)
      .max(200)
      .refine((list) => new Set(list.map((s) => s.toLowerCase())).size === list.length, {
        error: 'each serial once',
      })
      .optional(),
  })
  .strict()
  .refine((input) => (input.qty === undefined) !== (input.serialNos === undefined), {
    error: 'a quantity or serials, not both',
  });
export type PickDispatchInput = z.input<typeof PickDispatchInput>;

/** A package: its weight, and the dispatch lines and quantities packed in it. */
export const DispatchPackageInput = z
  .object({
    weightKg: z
      .string()
      .regex(/^\d{1,7}(\.\d{1,2})?$/)
      .optional(),
    lines: z
      .array(z.object({ lineId: IdSchema, qty: StockQtySchema }).strict())
      .min(1)
      .max(200),
  })
  .strict();
export type DispatchPackageInput = z.input<typeof DispatchPackageInput>;

/** What a dispatch's page showed whoever makes it ready: how much of each line is picked. */
export const DispatchAsRead = z.object({
  lines: z.array(z.object({ lineId: IdSchema, qtyPicked: StockQtySchema })),
});
export type DispatchAsRead = z.infer<typeof DispatchAsRead>;

/** What of a line is not picked, and so does not leave with the dispatch. */
export const DispatchLeftSchema = z.object({ lineId: IdSchema, qty: StockQtySchema }).strict();
export type DispatchLeft = z.infer<typeof DispatchLeftSchema>;

/** Picked and packed: the challan is numbered and the packages recorded. */
export const ReadyDispatchInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    /**
     * Every line that is not picked whole and what of it stays, as the question before Mark ready
     * named them. A dispatch that leaves something out, or something else, is refused without them.
     */
    without: z.array(DispatchLeftSchema).max(500).default([]),
    packages: z.array(DispatchPackageInput).max(999).default([]),
    ...vehicleFields,
    seen: DispatchAsRead.strict().optional(),
  })
  .strict();
export type ReadyDispatchInput = z.input<typeof ReadyDispatchInput>;

/** An e-way bill generated in Tally or on the portal, or its extension. */
export const RecordEwayBillInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    ewbNo: EwayBillNoSchema,
    validFrom: z.iso.datetime({ offset: true }),
    validUntil: z.iso.datetime({ offset: true }),
    vehicleNo: VehicleNoSchema.optional(),
    linkedRefType: EwayLinkedRefTypeSchema,
    /** The invoice's or challan's number, as printed: letters, digits and `/ . _ -`. */
    linkedRef: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9/._-]{0,59}$/),
  })
  .strict()
  .refine((input) => new Date(input.validUntil) > new Date(input.validFrom), {
    error: 'the validity ends after it starts',
    path: ['validUntil'],
  });
export type RecordEwayBillInput = z.input<typeof RecordEwayBillInput>;

/** The dispatch leaves the hub, through the gate. */
export const DepartDispatchInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema, ...vehicleFields })
  .strict();
export type DepartDispatchInput = z.input<typeof DepartDispatchInput>;

/** The material arrived, with the photo taken at the site (question 7 (a)). */
export const DeliverDispatchInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema, arrivalPhotoFileId: IdSchema })
  .strict();
export type DeliverDispatchInput = z.input<typeof DeliverDispatchInput>;

/**
 * F3 (docs/03-roadmap-appendix/phase4.md §8.4): the material of a delivery for the engineer's own
 * job arrived, with the photo they took at the site. `projectId` names the job whose order the
 * dispatch delivers, so the phone's later commands of that job wait behind it.
 */
export const ArriveDispatchInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    dispatchId: IdSchema,
    arrivalPhotoFileId: IdSchema,
  })
  .strict();
export type ArriveDispatchInput = z.input<typeof ArriveDispatchInput>;

/** How far a dispatch was as the question to cancel it was read. */
export const DispatchStateAsRead = z.object({
  state: DispatchStateSchema,
});
export type DispatchStateAsRead = z.infer<typeof DispatchStateAsRead>;

/** Cancel a dispatch not yet gone, with why; its picked stock goes back. */
export const CancelDispatchInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    reason: Reason,
    seen: DispatchStateAsRead.strict().optional(),
  })
  .strict();
export type CancelDispatchInput = z.input<typeof CancelDispatchInput>;

/** What a dispatch command answers: the dispatch, its state and what the step made. */
export const DispatchChangedDto = z
  .object({
    dispatchId: IdSchema,
    dispatchNo: z.number().int().min(1),
    state: DispatchStateSchema,
    /** The challan's number, from `ready` on. */
    challanNo: z.string().nullable(),
    /** The order's state after a delivery moved it; null when it did not change. */
    orderState: z.enum(['partially_dispatched', 'dispatched']).nullable(),
  })
  .strict();
export type DispatchChangedDto = z.infer<typeof DispatchChangedDto>;

/** What a pick answers: the line and how much of it is picked now. */
export const DispatchPickedDto = z
  .object({
    dispatchId: IdSchema,
    lineId: IdSchema,
    qtyPicked: StockQtySchema,
    qty: StockQtySchema,
  })
  .strict();
export type DispatchPickedDto = z.infer<typeof DispatchPickedDto>;

/** What recording an e-way bill answers. */
export const EwayBillRecordedDto = z
  .object({ dispatchId: IdSchema, ewayBillId: IdSchema, validUntil: z.date() })
  .strict();
export type EwayBillRecordedDto = z.infer<typeof EwayBillRecordedDto>;

/** The hourly e-way bill watch of one company (`inventory.eway.watch`, the platform's alone). */
export const EwayWatchInput = z.object({ entityId: EntityIdSchema }).strict();
export type EwayWatchInput = z.input<typeof EwayWatchInput>;

/** What one watch batch did: how many alerts it raised, and whether more were due. */
export const EwayWatchDto = z
  .object({ entityId: EntityIdSchema, alerted: z.number().int().min(0), more: z.boolean() })
  .strict();
export type EwayWatchDto = z.infer<typeof EwayWatchDto>;

/**
 * A delivery challan is printed as the goods went out (1) and, when its dispatch is cancelled after
 * that, once more marked cancelled (2). Both files are kept (docs/03-roadmap-appendix/phase3.md §8.1).
 */
export type ChallanPdfVersion = 1 | 2;
export const CHALLAN_PDF_AS_READY: ChallanPdfVersion = 1;
export const CHALLAN_PDF_CANCELLED: ChallanPdfVersion = 2;

/** The render worker attaches a delivery challan's PDF to its challan, as the version it printed. */
export const AttachChallanPdfInput = z
  .object({
    entityId: EntityIdSchema,
    challanId: IdSchema,
    fileId: IdSchema,
    version: z.union([z.literal(CHALLAN_PDF_AS_READY), z.literal(CHALLAN_PDF_CANCELLED)]),
  })
  .strict();
export type AttachChallanPdfInput = z.input<typeof AttachChallanPdfInput>;

export const ChallanPdfDto = z.object({ challanId: IdSchema, pdfFileId: IdSchema }).strict();
export type ChallanPdfDto = z.infer<typeof ChallanPdfDto>;

const PrintSerials = z.array(z.string());

/** One line of a printed challan: an item, or a kit with its components under it. */
export const ChallanPrintLineSchema = z
  .object({
    sku: z.string(),
    description: z.string(),
    hsn: z.string().nullable(),
    unit: z.string(),
    kit: z.boolean(),
    /** For a kit, the whole kits this dispatch carries: 0 when it goes in part. */
    qty: z.string(),
    /**
     * The value with GST of what goes; null on a transfer, whose value would be a cost, and for a
     * part of a kit whose parts have no values of their own (`partOfValue`).
     */
    value: z.string().nullable(),
    /** The worth with GST of the kit the goods are a part of, where that is all that is known. */
    partOfValue: z.string().nullable(),
    serials: PrintSerials,
    components: z.array(
      z
        .object({
          sku: z.string(),
          description: z.string(),
          unit: z.string(),
          qty: z.string(),
          /** The part's own value with GST; null where its kit is valued as a whole. */
          value: z.string().nullable(),
          serials: PrintSerials,
        })
        .strict(),
    ),
  })
  .strict();

const PrintHub = z
  .object({
    code: z.string(),
    name: z.string(),
    /** Where the hub is, when its record says. */
    address: z.string().nullable(),
    pin: z.string().nullable(),
  })
  .strict();

/** What the render worker prints on a delivery challan (`app.challan_for_print()`). */
export const ChallanForPrintSchema = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    challanNo: z.string(),
    createdAt: z.string(),
    dispatchId: IdSchema,
    dispatchNo: z.number().int(),
    kind: DispatchKindSchema,
    state: DispatchStateSchema,
    /** When its dispatch was cancelled; null while it stands. */
    cancelledAt: z.string().nullable(),
    vehicleNo: z.string().nullable(),
    driverName: z.string().nullable(),
    consignmentValue: z.string().nullable(),
    fromHub: PrintHub,
    toHub: PrintHub.nullable(),
    soNo: z.string().nullable(),
    placeOfSupplyState: z.string().nullable(),
    customerName: z.string().nullable(),
    customerGstin: z.string().nullable(),
    site: z
      .object({
        address: z.string().nullable(),
        village: z.string().nullable(),
        tehsil: z.string().nullable(),
        district: z.string().nullable(),
        pin: z.string().nullable(),
      })
      .strict()
      .nullable(),
    ewayBillNo: z.string().nullable(),
    packages: z.number().int().min(0),
    lines: z.array(ChallanPrintLineSchema),
  })
  .strict();
export type ChallanForPrint = z.infer<typeof ChallanForPrintSchema>;

// --- The dispatch screens' reads ---------------------------------------------------------------

/** The list's sections: to pick (draft), ready, in transit, and delivered today. */
export const DISPATCH_LIST_VIEWS = ['to_pick', 'ready', 'in_transit', 'delivered_today'] as const;
export const DispatchListViewSchema = z.enum(DISPATCH_LIST_VIEWS);
export type DispatchListView = z.infer<typeof DispatchListViewSchema>;

export const ListDispatchesInput = z
  .object({
    entityId: EntityIdSchema,
    view: DispatchListViewSchema,
    limit: z.number().int().min(1).max(100).default(50),
    /** The last row of the page before (`createdAt` and `id`), for the next page. */
    after: z.object({ createdAt: z.iso.datetime(), id: IdSchema }).strict().optional(),
  })
  .strict();
export type ListDispatchesInput = z.input<typeof ListDispatchesInput>;

/** A dispatch as a list shows it: no value, no cost. */
export const DispatchRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    dispatchNo: z.number().int().min(1),
    kind: DispatchKindSchema,
    state: DispatchStateSchema,
    salesOrderId: IdSchema.nullable(),
    soNo: z.string().nullable(),
    customerName: z.string().nullable(),
    /** The site's village and district, where the dispatch goes. */
    place: z.string().nullable(),
    fromHubName: z.string(),
    toHubName: z.string().nullable(),
    challanNo: z.string().nullable(),
    /** The latest e-way bill's validity. */
    ewayValidUntil: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    departedAt: z.iso.datetime().nullable(),
    deliveredAt: z.iso.datetime().nullable(),
  })
  .strict();
export type DispatchRowDto = z.infer<typeof DispatchRowDto>;

export const DispatchListDto = z
  .object({
    items: z.array(DispatchRowDto),
    /** The cursor of the next page, when there is one. */
    next: z.object({ createdAt: z.iso.datetime(), id: IdSchema }).strict().nullable(),
    /**
     * How many dispatches the section holds in all, on the first page of a section that is work
     * to do (to pick, ready, in transit); null for the day's deliveries and for a later page.
     */
    waiting: z.number().int().min(0).nullable(),
  })
  .strict();
export type DispatchListDto = z.infer<typeof DispatchListDto>;

export const ListLapsingDispatchesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListLapsingDispatchesInput = z.input<typeof ListLapsingDispatchesInput>;

export const ReadDispatchInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema })
  .strict();
export type ReadDispatchInput = z.input<typeof ReadDispatchInput>;

/**
 * What may keep a ready dispatch from leaving, in the order the gate asks: its e-way bill (none,
 * without the vehicle, not valid yet, lapsed), a payment due before dispatch, the customer's loan,
 * the made-in-India panels. Each is the reason the gate itself refuses with.
 */
export const DISPATCH_GATE_HOLDS = [
  'eway_bill_required',
  'vehicle_required',
  'eway_bill_not_yet_valid',
  'eway_bill_expired',
  'payment_milestone_open',
  'loan_gate_pending',
  'loan_rejected',
  'dcr_serials_unvalidated',
] as const satisfies readonly (DispatchRefusal | DispatchGateRefusal)[];
export const DispatchGateHoldSchema = z.enum(DISPATCH_GATE_HOLDS);
export type DispatchGateHold = z.infer<typeof DispatchGateHoldSchema>;

/**
 * What a reader is told that a dispatch waits for: the gate's own reasons, or, to who may read
 * neither the payment nor the loan that holds it, only that Accounts sees to it.
 */
export const DISPATCH_HOLDS = [...DISPATCH_GATE_HOLDS, 'accounts_to_clear'] as const;
export const DispatchHoldSchema = z.enum(DISPATCH_HOLDS);
export type DispatchHold = z.infer<typeof DispatchHoldSchema>;

export const ReadDispatchHoldsInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema })
  .strict();
export type ReadDispatchHoldsInput = z.input<typeof ReadDispatchHoldsInput>;

/**
 * What keeps a ready dispatch from leaving now, as far as the reader may know it; empty for one in
 * any other state. Reasons only: never an amount, a lender or a reference.
 */
export const DispatchHoldsDto = z
  .object({ dispatchId: IdSchema, holds: z.array(DispatchHoldSchema) })
  .strict();
export type DispatchHoldsDto = z.infer<typeof DispatchHoldsDto>;

/** A line of a dispatch, as the sheet and the picking screen show it. */
export const DispatchLineDto = z
  .object({
    id: IdSchema,
    position: z.number().int().min(1),
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    hsn: z.string().nullable(),
    unit: ItemUnitSchema,
    tracked: z.boolean(),
    /** A kit's component: the kit's order line description. */
    kitName: z.string().nullable(),
    qty: StockQtySchema,
    qtyPicked: StockQtySchema,
    /**
     * The line's value with GST, for a delivery from `ready` on, to whoever reads an order's
     * amounts; never a transfer's, nor a part's of a kit that is valued as a whole.
     */
    value: z.string().nullable(),
    /** The worth with GST of the kit it is a part of, where a part had no price of its own. */
    kitValue: z.string().nullable(),
    serials: z.array(z.string()),
  })
  .strict();
export type DispatchLineDto = z.infer<typeof DispatchLineDto>;

export const DispatchEwayBillDto = z
  .object({
    id: IdSchema,
    ewbNo: z.string(),
    validFrom: z.iso.datetime(),
    validUntil: z.iso.datetime(),
    vehicleNo: z.string().nullable(),
    linkedRefType: EwayLinkedRefTypeSchema,
    linkedRef: z.string(),
    recordedAt: z.iso.datetime(),
  })
  .strict();
export type DispatchEwayBillDto = z.infer<typeof DispatchEwayBillDto>;

/** The dispatch sheet. A transfer's consignment value is a cost: shown only with finance.cost.read. */
export const DispatchSheetDto = DispatchRowDto.extend({
  vehicleNo: z.string().nullable(),
  driverName: z.string().nullable(),
  driverPhone: z.string().nullable(),
  addressLines: z.array(z.string()),
  consignmentValue: z.string().nullable(),
  /** The value counts a whole kit, since a part of it had no price when the order was made. */
  valuedByKit: z.boolean(),
  needsEwayBill: z.boolean().nullable(),
  cancelReason: z.string().nullable(),
  arrivalPhotoFileId: IdSchema.nullable(),
  challan: z
    .object({
      id: IdSchema,
      challanNo: z.string(),
      /** As it was printed when the dispatch was ready. */
      pdfFileId: IdSchema.nullable(),
      /** The one marked cancelled, printed once the dispatch was cancelled. */
      cancelledPdfFileId: IdSchema.nullable(),
    })
    .strict()
    .nullable(),
  lines: z.array(DispatchLineDto),
  packages: z.array(
    z
      .object({
        /** What its label is printed by (`inventory.label.print`). */
        id: IdSchema,
        packageNo: z.number().int().min(1),
        weightKg: z.string().nullable(),
        lines: z.array(z.object({ lineId: IdSchema, qty: StockQtySchema }).strict()),
      })
      .strict(),
  ),
  ewayBills: z.array(DispatchEwayBillDto),
}).strict();
export type DispatchSheetDto = z.infer<typeof DispatchSheetDto>;

export const ListOrderDispatchesInput = z
  .object({ entityId: EntityIdSchema, salesOrderId: IdSchema })
  .strict();
export type ListOrderDispatchesInput = z.input<typeof ListOrderDispatchesInput>;

/** An order's Dispatch tab: its dispatches, and the hubs holding its stock with no open dispatch. */
export const OrderDispatchesDto = z
  .object({
    dispatches: z.array(DispatchRowDto),
    hubs: z.array(
      z.object({ hubId: IdSchema, hubName: z.string(), lines: z.number().int().min(1) }).strict(),
    ),
  })
  .strict();
export type OrderDispatchesDto = z.infer<typeof OrderDispatchesDto>;

/** What the picking screen asks of one scanned code, with the line in hand. */
export const ResolveDispatchScanInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    lineId: IdSchema,
    code: z.string().trim().min(1).max(200),
  })
  .strict();
export type ResolveDispatchScanInput = z.input<typeof ResolveDispatchScanInput>;

/**
 * A serial the company holds of an item this dispatch carries, by its number, and the line it
 * belongs to, which may be another than the one in hand; or why not.
 */
export const DispatchScanDto = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal('known'), value: z.string(), lineId: IdSchema }).strict(),
  z.object({ verdict: z.literal('unknown') }).strict(),
  z.object({ verdict: z.literal('wrong_pattern') }).strict(),
]);
export type DispatchScanDto = z.infer<typeof DispatchScanDto>;
