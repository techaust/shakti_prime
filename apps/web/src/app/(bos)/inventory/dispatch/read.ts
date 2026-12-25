import type { DispatchSheetDto, PermissionGrant, Principal } from '@shakti/contracts';
import type { UserAccess } from '@shakti/domain';
import { readDispatchSheet } from '../../../../actions/dispatch';
import type { ActionResult } from '../../../../actions/result';
import { dispatchCompanies } from './companies';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The dispatch an address names, looked for in the companies the person reads dispatches in, since
 * the address names no company. Undefined for one the person may not read, or that is none.
 */
export async function readDispatchOf(
  principal: Principal,
  access: UserAccess,
  id: string,
): Promise<ActionResult<DispatchSheetDto> | undefined> {
  if (!UUID.test(id)) return undefined;
  for (const entityId of Object.keys(dispatchCompanies(principal, access.entities)).map(Number)) {
    const result = await readDispatchSheet({ entityId, dispatchId: id });
    if (result.ok || result.error !== 'dispatch_missing') return result;
  }
  return undefined;
}

/** The person's grants in the dispatch's company, which decide what its pages offer. */
export function grantsIn(
  principal: Principal,
  access: UserAccess,
  entityId: number,
): readonly PermissionGrant[] {
  return access.entities.find((e) => e.entityId === entityId)?.grants ?? principal.permissions;
}
