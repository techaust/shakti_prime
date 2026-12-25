import { eq, isNull, and, or, type AnyColumn, type SQL } from 'drizzle-orm';

/** A setting of HR's (a shift, a kind of leave) in use in a company: its own, or the group's. */
export function offeredIn(
  setting: { archivedAt: AnyColumn; entityId: AnyColumn },
  entityId: number,
): SQL | undefined {
  return and(
    isNull(setting.archivedAt),
    or(isNull(setting.entityId), eq(setting.entityId, entityId)),
  );
}
