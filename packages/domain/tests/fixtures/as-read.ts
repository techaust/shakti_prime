import { asMigrator } from '@shakti/db/testing';

/**
 * A setting (a shift, a kind of leave, an office) as the form that changes it sends it back: the
 * whole row, with the time it was read at in the place of the row's own.
 */
export function asRead<T extends { updatedAt: string }>({ updatedAt, ...row }: T) {
  return { ...row, expectedUpdatedAt: updatedAt };
}

/** When a company's holiday of a day was last changed, as `hr.holiday.set` takes it; null for none. */
export async function holidayReadAt(entityId: number, date: string): Promise<string | null> {
  const [row] = await asMigrator(
    (m) => m<{ updated_at: Date }[]>`
      select updated_at from holidays where entity_id = ${entityId} and on_date = ${date}`,
  );
  return row?.updated_at.toISOString() ?? null;
}
