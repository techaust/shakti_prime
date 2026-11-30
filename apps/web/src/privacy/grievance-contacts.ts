import type { PublicGrievanceContactDto } from '@shakti/contracts';
import { executeQuery, publicGrievanceContacts } from '@shakti/domain';
import { logger } from '../log';
import { systemWorkersPrincipal } from '../workers/events/system-principal';

/**
 * The grievance contacts the client published (DP1, point 5), for the public privacy notice and
 * the landing page, which no one is signed in to: read as the platform's worker principal through
 * `app.privacy_grievance_contacts()`, which answers every live company's contact and nothing else.
 * Empty until one is set, and empty when the database cannot be reached, so a page never shows a
 * contact block it cannot fill.
 */
export async function grievanceContacts(requestId: string): Promise<PublicGrievanceContactDto[]> {
  try {
    return await executeQuery(
      systemWorkersPrincipal(null),
      { entityIds: [], requestId },
      (ctx) => publicGrievanceContacts(ctx),
      { name: 'grievanceContacts' },
    );
  } catch (error) {
    logger.log('warn', 'privacy.contacts_unavailable', { requestId, error });
    return [];
  }
}
