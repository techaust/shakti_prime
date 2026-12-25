import { z } from 'zod';

/** Catalogue and pricing enumerations (docs/05-database.md §6.3). Values are the DB check lists. */
export const ItemUnitSchema = z.enum(['nos', 'set', 'metre', 'kg', 'litre', 'kw', 'hour']);
export type ItemUnit = z.infer<typeof ItemUnitSchema>;

/** The units that count pieces, so a quantity in one is a whole number; the others are measured. */
export const PIECE_UNITS = ['nos', 'set'] as const satisfies readonly ItemUnit[];

/** Whether a quantity (`7.500`) is a part of a piece, which nobody can take, count or move. */
export function isPartOfPiece(unit: string, qty: string): boolean {
  return PIECE_UNITS.some((piece) => piece === unit) && !Number.isInteger(Number(qty));
}

/**
 * What an item is (INV-01). Each category has its own specifications (`catalogue/specs.ts`),
 * which sizing, quotes and board cards read by key.
 */
export const ItemCategorySchema = z.enum([
  'pump',
  'motor',
  'solar_module',
  'controller',
  'structure',
  'cable',
  'pipe',
  'inverter',
  'battery',
  'other',
]);
export type ItemCategory = z.infer<typeof ItemCategorySchema>;

/** The three tiers of docs/01-blueprint.md §8.3; the list is extensible from Admin, not from code. */
export const PriceTierCodeSchema = z.enum(['retail', 'dealer', 'commercial']);
export type PriceTierCode = z.infer<typeof PriceTierCodeSchema>;

/** Money as the API carries it: rupees with two decimals, never a float (docs/06-api.md §1). */
export const MoneySchema = z.string().regex(/^\d{1,12}\.\d{2}$/);
export type Money = z.infer<typeof MoneySchema>;

/** Money that may be negative: a document's rupee round-off, or a Tally debit or credit side. */
export const SignedMoneySchema = z.string().regex(/^-?\d{1,12}\.\d{2}$/);
export type SignedMoney = z.infer<typeof SignedMoneySchema>;

/** Rates such as costs keep four decimals (docs/05-database.md §2). */
export const RateSchema = z.string().regex(/^\d{1,10}\.\d{4}$/);
export type Rate = z.infer<typeof RateSchema>;

/** HSN codes have 4, 6 or 8 digits, as the database checks on items and GST rates. */
export const HsnSchema = z
  .string()
  .regex(/^([0-9]{4}|[0-9]{6}|[0-9]{8})$/, { error: 'hsn_invalid' });
