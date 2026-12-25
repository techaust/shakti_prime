import type { RequestTx } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';

/**
 * A row ready to add that may already be on the list: it was suggested a customer, a vendor or
 * another row of its name, and is not added to the customer it matched; or its GSTIN is of a vendor
 * entered since the file was brought in.
 */
export function isSuggested(state: SQL, dedupe: SQL): SQL {
  return sql`(${state} = 'valid' and ${dedupe} is not null and ${dedupe} ->> 'linkedTo' is null
    and (coalesce(jsonb_array_length(${dedupe} -> 'existing'), 0) > 0
         or ${dedupe} -> 'vendors' is not null or ${dedupe} -> 'sameNameRowNo' is not null
         or ${dedupe} -> 'enteredSince' is not null))`;
}

/** How many rows of a job that are ready to add may already be on the list. */
export async function suggestedRows(tx: RequestTx, jobId: string): Promise<number> {
  const [row] = (await tx.execute(sql`
    select count(*)::int as rows from import_rows r
     where r.job_id = ${jobId} and ${isSuggested(sql`r.state`, sql`r.dedupe_json`)}`)) as unknown as {
    rows: number;
  }[];
  return row?.rows ?? 0;
}
