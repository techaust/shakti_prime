import { commaProblem, withoutCommas, type ImportRowErrorCode } from '@shakti/contracts';

/**
 * A number as a file's cell writes it, without the commas that group its thousands, or why it is
 * none. Whether the rest is a number the field takes is the caller's to say. A workbook's cell that
 * holds a number comes with a point and no comma, whatever the sheet shows (`parse.ts`).
 */
export function numberCell(cell: string): string | { code: ImportRowErrorCode } {
  return (
    withoutCommas(cell) ?? { code: commaProblem(cell) === undefined ? 'invalid' : 'comma_unclear' }
  );
}
