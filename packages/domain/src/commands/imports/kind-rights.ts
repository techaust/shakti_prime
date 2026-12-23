import type { ImplementedImportKind, Principal } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { checkPermission } from '../../command/run-command';
import {
  assertGroupImport,
  assertInstalledBaseImport,
  assertItemImport,
  assertVendorImport,
} from './shared';

/**
 * What a kind of import asks of the person beside `imports.write`, in one place for the command
 * that throws an import away and for the read of the kinds a person may bring in. The rights are
 * those `imports.job.create` checks; `import-kinds-read.test.ts` holds the two to each other.
 */
export async function assertImportKindRights(
  ctx: { tx: RequestTx; principal: Principal },
  kind: ImplementedImportKind,
): Promise<void> {
  switch (kind) {
    case 'pin_codes':
      return assertGroupImport(ctx);
    case 'items':
      return assertItemImport(ctx);
    case 'vendors':
      return assertVendorImport(ctx.principal);
    case 'installed_base':
      return assertInstalledBaseImport(ctx.principal);
    case 'opening_stock':
      checkPermission(ctx.principal, 'finance.cost.read', 'entity');
      checkPermission(ctx.principal, 'inventory.stock.adjust', 'entity');
      return;
    case 'leads':
    case 'accounts':
      return;
  }
}
