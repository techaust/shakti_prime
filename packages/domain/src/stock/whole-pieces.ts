import { DomainError, isPartOfPiece } from '@shakti/contracts';

/**
 * Refuses a part of a piece of an item counted in pieces (`nos`, `set`): a person takes, counts and
 * moves whole ones, and a part is a slip of the fingers. What is measured takes any part.
 */
export function assertWholePieces(unit: string, qty: string): void {
  if (!isPartOfPiece(unit, qty)) return;
  throw new DomainError('validation_failed', 'a part of a piece', {
    reason: 'stock_qty_whole',
    field: 'qty',
  });
}
