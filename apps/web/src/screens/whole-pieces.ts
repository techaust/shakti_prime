// By itself, so that the counting page carries none of the stock screens' other helpers.
import { PIECE_UNITS } from './contract-values';

/** Whether a number typed is a part of a piece, of an item counted in pieces: nobody can take one. */
export function partOfPiece(unit: string, qty: number): boolean {
  return PIECE_UNITS.some((piece) => piece === unit) && !Number.isInteger(qty);
}
