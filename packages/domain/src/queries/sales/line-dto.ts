import type { QuoteLineDto } from '@shakti/contracts';
import type { schema } from '@shakti/db';

/**
 * The priced columns a quote line, an order line and a proforma line (FN1) share; an order line's
 * own columns (H2's `qty_backordered`) stay out of the copy.
 */
type LineRow = Pick<
  typeof schema.quoteLines.$inferSelect,
  | 'position'
  | 'itemId'
  | 'kitId'
  | 'description'
  | 'sku'
  | 'unit'
  | 'qty'
  | 'unitPrice'
  | 'hsn'
  | 'worksContract'
  | 'taxRateId'
  | 'taxRatePct'
  | 'compositeRuleId'
  | 'goodsRatePct'
  | 'servicesRatePct'
  | 'taxableValue'
  | 'goodsTaxable'
  | 'servicesTaxable'
  | 'cgst'
  | 'sgst'
  | 'igst'
  | 'lineTotal'
>;

/** A stored quote, order or proforma line as the reads and the order copy carry it (`QuoteLineDto`). */
export function toLineDto(line: LineRow): QuoteLineDto {
  return {
    position: line.position,
    itemId: line.itemId,
    kitId: line.kitId,
    description: line.description,
    sku: line.sku,
    unit: line.unit as QuoteLineDto['unit'],
    qty: line.qty,
    unitPrice: line.unitPrice,
    hsn: line.hsn,
    worksContract: line.worksContract,
    taxRateId: line.taxRateId,
    taxRatePct: line.taxRatePct,
    compositeRuleId: line.compositeRuleId,
    goodsRatePct: line.goodsRatePct,
    servicesRatePct: line.servicesRatePct,
    taxableValue: line.taxableValue,
    goodsTaxable: line.goodsTaxable,
    servicesTaxable: line.servicesTaxable,
    cgst: line.cgst,
    sgst: line.sgst,
    igst: line.igst,
    lineTotal: line.lineTotal,
  };
}
