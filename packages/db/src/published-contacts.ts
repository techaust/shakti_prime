import { sql } from 'drizzle-orm';
import { rawDb, readerConfigured, readerDb } from './client';

/** A company's grievance contact as the client published it (DP1). */
export interface PublishedGrievanceContactRow {
  entityId: number;
  company: string;
  name: string;
  email: string;
  phone: string;
}

/**
 * The grievance contacts the client published, for the public privacy notice and the landing page
 * (DP1, review finding 7): read with no principal and no request settings, through
 * `app.published_grievance_contacts()`, which answers only the live companies' names and the
 * contacts' name, email and phone and opens nothing else. On the queries' `app_reader` pool when
 * it is set, as `app_user` otherwise; a read-only transaction either way.
 */
export async function readPublishedGrievanceContacts(): Promise<PublishedGrievanceContactRow[]> {
  const db = readerConfigured() ? readerDb() : rawDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`);
    return (await tx.execute(sql`
      select entity_id as "entityId", brand_name as company, name, email, phone
        from app.published_grievance_contacts()`)) as unknown as PublishedGrievanceContactRow[];
  });
}
