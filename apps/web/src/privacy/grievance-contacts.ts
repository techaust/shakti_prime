import type { PublicGrievanceContactDto } from '@shakti/contracts';
import { publishedGrievanceContacts } from '@shakti/domain';
import { logger } from '../log';

/** How long this process keeps the contacts it read (review finding 7). */
export const GRIEVANCE_CONTACTS_TTL_MS = 5 * 60 * 1000;

let cached: { at: number; contacts: PublicGrievanceContactDto[] } | undefined;

/**
 * The grievance contacts the client published (DP1, point 5), for the public privacy notice and
 * the landing page, which no one is signed in to: read with no principal
 * (`publishedGrievanceContacts`) and kept in this process for five minutes, so a visit is not a
 * database transaction; changing a contact forgets them (`forgetGrievanceContacts`). Empty until
 * one is set, and empty when the database cannot be reached, so a page never shows a contact block
 * it cannot fill.
 */
export async function grievanceContacts(now = Date.now()): Promise<PublicGrievanceContactDto[]> {
  if (cached !== undefined && now - cached.at < GRIEVANCE_CONTACTS_TTL_MS) return cached.contacts;
  try {
    const contacts = await publishedGrievanceContacts();
    cached = { at: now, contacts };
    return contacts;
  } catch (error) {
    logger.log('warn', 'privacy.contacts_unavailable', { error });
    return [];
  }
}

/** Forgets the kept contacts, so the next visit reads them again (a contact was changed). */
export function forgetGrievanceContacts(): void {
  cached = undefined;
}
