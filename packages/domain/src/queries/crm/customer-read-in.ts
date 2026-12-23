import { sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/**
 * Whether the caller reads the customer in the record's own company, for a search whose request
 * covers several. The record's page asks that company alone, so a record whose customer the caller
 * reads only through another company (its lead there is archived) would be found and not open.
 */
export function customerReadIn(accountId: PgColumn, entityId: PgColumn): SQL {
  return sql`exists (select 1 from account_entities ae
    where ae.account_id = ${accountId} and ae.entity_id = ${entityId})`;
}
