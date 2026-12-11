import {
  DomainError,
  SerialDcrCertificateSetDto,
  SetSerialDcrCertificateInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { inArray, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * J8 (docs/03-roadmap-appendix/phase4.md §8.1, PRD PRJ-02): the DCR certificate number of a DCR
 * item's serial, corrected after receipt. The refusals of `app.serial_dcr_set()`, the one writer
 * besides the receipt's, and of the serials' own guard and check.
 */
export const DCR_CERTIFICATE_CONSTRAINT_REASONS = {
  dcr_certificate_invalid: 'dcr_certificate_invalid',
  dcr_certificate_reason: 'dcr_certificate_reason',
  dcr_certificate_not_dcr_item: 'dcr_certificate_not_dcr_item',
  dcr_certificate_kept: 'dcr_certificate_kept',
  dcr_serials_count: 'dcr_serials_count',
  dcr_serial_missing: 'dcr_serial_missing',
  serials_dcr_certificate_no_check: 'dcr_certificate_invalid',
} as const;

interface Change {
  serialId: string;
  serialNo: string;
  before: string | null;
}

/**
 * `inventory.serial.dcr_certificate.set`: one certificate number for up to 200 serials of the
 * company's DCR items, in any state, with a reason (`inventory.stock.adjust`, people only). A
 * number is replaced, never cleared; a serial already carrying it is left as it is. Each serial
 * changed is recorded with its number before and after, kept whole as a reference. No event.
 */
export const setSerialDcrCertificate = defineCommand({
  name: 'inventory.serial.dcr_certificate.set',
  permission: 'inventory.stock.adjust',
  minScope: 'entity',
  peopleOnly: true,
  input: SetSerialDcrCertificateInput,
  output: SerialDcrCertificateSetDto,
  auditFields: ['dcrCertificateNo', 'serialNo', 'reason'],
  // A manufacturer's certificate number is a reference that may run to twelve digits or more.
  unmaskedFields: ['certificateNo'],
  constraintReasons: DCR_CERTIFICATE_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(
      sql`select app.serial_dcr_set(${input.entityId}::smallint,
                 ${`{${input.serialIds.join(',')}}`}::uuid[], ${input.certificateNo},
                 ${input.reason}) as changes`,
    )) as unknown as { changes: Change[] | null }[];
    if (!row?.changes) throw new DomainError('internal', 'the change answered nothing');
    for (const change of row.changes) {
      ctx.audit({
        aggregateType: 'serial',
        aggregateId: change.serialId,
        entityId: input.entityId,
        before: { serialNo: change.serialNo, dcrCertificateNo: change.before },
        after: {
          serialNo: change.serialNo,
          dcrCertificateNo: input.certificateNo,
          reason: input.reason,
        },
      });
    }
    return {
      entityId: input.entityId,
      certificateNo: input.certificateNo,
      changed: row.changes.map((c) => c.serialId),
    };
  },
});

/** A receipt line's certificate number, as `procurement.grn.post` was given it. */
export interface ReceiptCertificate {
  receiptLineId: string;
  itemId: string;
  tracked: boolean;
  certificateNo: string;
}

/**
 * At receipt (`procurement.grn.post`, after `app.goods_receipt_post()` in its transaction): each
 * number given for a line goes on every serial of that line still without one, through
 * `app.serial_dcr_receipt()`. A number for a line whose item is not DCR is refused
 * (`dcr_certificate_not_dcr_item`), and one for an item not tracked by serial too, since no serial
 * would carry it (`goods_receipt_serials_untracked`). Each serial written is recorded.
 */
export async function recordReceiptCertificates(
  ctx: CommandContext,
  entityId: number,
  receiptId: string,
  certificates: readonly ReceiptCertificate[],
): Promise<void> {
  if (certificates.length === 0) return;
  const i = schema.items;
  const dcrItems = new Set(
    (
      await ctx.tx
        .select({ id: i.id, isDcr: i.isDcr })
        .from(i)
        .where(
          inArray(
            i.id,
            certificates.map((c) => c.itemId),
          ),
        )
    )
      .filter((r) => r.isDcr)
      .map((r) => r.id),
  );
  for (const c of certificates) {
    if (!dcrItems.has(c.itemId)) {
      throw new DomainError('validation_failed', 'the item is not a DCR item', {
        reason: 'dcr_certificate_not_dcr_item',
        itemId: c.itemId,
      });
    }
    if (!c.tracked) {
      throw new DomainError('validation_failed', 'the item has no serials', {
        reason: 'goods_receipt_serials_untracked',
        itemId: c.itemId,
      });
    }
  }
  const map = Object.fromEntries(certificates.map((c) => [c.receiptLineId, c.certificateNo]));
  const [row] = (await ctx.tx.execute(
    sql`select app.serial_dcr_receipt(${receiptId}::uuid, ${JSON.stringify(map)}::jsonb) as ids`,
  )) as unknown as { ids: string[] | null }[];
  const byLine = new Map(certificates.map((c) => [c.receiptLineId, c.certificateNo]));
  const s = schema.serials;
  const written = row?.ids ?? [];
  if (written.length === 0) return;
  const rows = await ctx.tx
    .select({ id: s.id, serialNo: s.serialNo, receiptLineId: s.receiptLineId })
    .from(s)
    .where(inArray(s.id, written));
  for (const serial of rows) {
    ctx.audit({
      aggregateType: 'serial',
      aggregateId: serial.id,
      entityId,
      before: { serialNo: serial.serialNo, dcrCertificateNo: null },
      after: {
        serialNo: serial.serialNo,
        dcrCertificateNo:
          serial.receiptLineId === null ? null : (byLine.get(serial.receiptLineId) ?? null),
      },
    });
  }
}
