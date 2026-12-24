import {
  AttachChallanPdfInput,
  ChallanPdfDto,
  DomainError,
  EwayWatchDto,
  EwayWatchInput,
  newId,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';
import { assertEntityInScope } from '../imports/shared';
import { dispatchCall } from './dispatch-shared';

/** How many dispatches one watch batch tells of at most; the run takes another batch when full. */
export const EWAY_WATCH_BATCH = 200;

const HOUR_MS = 3_600_000;

interface AlertRow {
  dispatchId: string;
  createdBy: string;
  ewayBillId: string;
  stage: 'lapsing' | 'lapsed';
  validUntil: Date | string;
}

/**
 * `inventory.eway.watch` (D2, INV-05, docs/03-roadmap-appendix/phase3.md §8.1): the hourly watch of
 * one company, as the platform's worker principal (the platform-only `inventory.eway.watch`). The
 * dispatches in transit whose latest e-way bill lapses within `WORKSHOP_DEFAULTS.dispatch.
 * ewayWarningHours`, or has lapsed, are found and marked through `app.eway_watch()`, once a stage of
 * each bill, and `inventory.eway.alert` tells each one's maker and the company's Inventory
 * Managers. One audit row per run that told anyone; `more` when a batch was full.
 */
export const watchEwayBills = defineCommand({
  name: 'inventory.eway.watch',
  permission: 'inventory.eway.watch',
  minScope: 'all',
  input: EwayWatchInput,
  output: EwayWatchDto,
  auditFields: ['alerted'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const warnUntil = new Date(
      ctx.now.getTime() + WORKSHOP_DEFAULTS.dispatch.ewayWarningHours * HOUR_MS,
    );
    const rows = await dispatchCall<AlertRow>(
      ctx.tx,
      sql`select dispatch_id as "dispatchId", created_by as "createdBy",
                 eway_bill_id as "ewayBillId", stage, valid_until as "validUntil"
            from app.eway_watch(${input.entityId}::smallint, ${warnUntil.toISOString()}::timestamptz,
                                ${EWAY_WATCH_BATCH}::integer)`,
    );
    for (const row of rows) {
      ctx.emit({
        type: 'inventory.eway.alert',
        entityId: input.entityId,
        aggregateType: 'dispatch',
        aggregateId: row.dispatchId,
        payload: {
          dispatchId: row.dispatchId,
          ewayBillId: row.ewayBillId,
          createdBy: row.createdBy,
          stage: row.stage,
          validUntil: new Date(row.validUntil).toISOString(),
        },
      });
    }
    if (rows.length > 0) {
      ctx.audit({
        aggregateType: 'eway_watch',
        aggregateId: newId(),
        entityId: input.entityId,
        before: null,
        after: { alerted: rows.length },
      });
    }
    return {
      entityId: input.entityId,
      alerted: rows.length,
      more: rows.length === EWAY_WATCH_BATCH,
    };
  },
});

/**
 * `inventory.challan.pdf.attach` (ADR 0009): the render worker attaches the delivery challan's PDF
 * it printed and recorded (`files.document.record`) to its challan. Only the worker principal holds
 * `files.process`, and it reaches the challan only through `app.attach_challan_pdf()`, which takes
 * a ready `challan_pdf` file of the challan's company for each version once: the challan as ready,
 * and the one marked cancelled for a dispatch that is cancelled alone, kept beside the first. A
 * delivery that runs again attaches nothing new.
 */
export const attachChallanPdf = defineCommand({
  name: 'inventory.challan.pdf.attach',
  permission: 'files.process',
  minScope: 'entity',
  input: AttachChallanPdfInput,
  output: ChallanPdfDto,
  auditFields: [],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.attach_challan_pdf(${input.entityId}::smallint, ${input.challanId}::uuid, ${input.fileId}::uuid,
                                         ${input.version}::int) as attached`,
    )) as unknown as { attached: boolean }[];
    if (rows[0]?.attached !== true) {
      throw new DomainError('conflict', `challan ${input.challanId} takes no PDF ${input.fileId}`, {
        reason: 'challan_pdf_mismatch',
      });
    }
    ctx.audit({
      aggregateType: 'delivery_challan',
      aggregateId: input.challanId,
      entityId: input.entityId,
      after: { pdfFileId: input.fileId },
    });
    return { challanId: input.challanId, pdfFileId: input.fileId };
  },
});
