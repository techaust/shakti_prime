import { hasGrant, type PermissionGrant } from '@shakti/contracts';
import type { LeadFormCompany } from '../../../components/leads/new-lead-form';

/** The companies being viewed that the person may add a lead in, as the New lead form offers them. */
export function leadFormCompanies(
  entities: readonly { entityId: number; entityName: string; grants: readonly PermissionGrant[] }[],
  viewed: readonly number[],
): LeadFormCompany[] {
  return entities
    .filter(
      (e) =>
        viewed.includes(e.entityId) &&
        hasGrant(e.grants, 'crm.lead.write', 'own') &&
        hasGrant(e.grants, 'crm.account.write', 'own'),
    )
    .map((e) => ({
      id: e.entityId,
      name: e.entityName,
      // Only an Executive makes a customer a dealer (the owner's decision of 13-10-2026).
      mayMakeDealer: hasGrant(e.grants, 'sales.credit.write', 'entity'),
      mayCall: hasGrant(e.grants, 'calls.log', 'own'),
    }));
}
