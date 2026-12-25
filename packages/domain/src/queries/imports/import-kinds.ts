import {
  DomainError,
  IMPLEMENTED_IMPORT_KINDS,
  type ImplementedImportKind,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { checkPermission } from '../../command/run-command';
import { assertImportKindRights } from '../../commands/imports/kind-rights';

/**
 * The kinds of file the caller may bring in with the companies of this request (vs-buying), in the
 * order the kinds are listed: a kind shared by the group only with every company chosen, and the
 * others by the rights `imports.job.create` asks. The list is what the new import offers and what
 * the ready-made file is given for; the command checks the same rights again.
 */
export async function listImportKinds(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
): Promise<ImplementedImportKind[]> {
  checkPermission(ctx.principal, 'imports.write', 'entity');
  const kinds: ImplementedImportKind[] = [];
  for (const kind of IMPLEMENTED_IMPORT_KINDS) {
    try {
      await assertImportKindRights(ctx, kind);
      kinds.push(kind);
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== 'forbidden') throw error;
    }
  }
  return kinds;
}
