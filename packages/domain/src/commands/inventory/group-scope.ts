import { DomainError } from '@shakti/contracts';
import type { CommandContext } from '../../command/context';
import { requestCoversAllCompanies } from '../../queries/tax/tax-settings';

/**
 * Refuses a change to a hub or bin from a request that does not act for every active company
 * (ADR 0016). Hubs and bins hold every company's stock, so an Executive acting in one company must
 * not rename, add or archive what the others use. The write policies of `warehouses` and `bins`
 * hold the same rule.
 */
export async function assertHubGroupScope(ctx: Pick<CommandContext, 'tx'>): Promise<void> {
  if (!(await requestCoversAllCompanies(ctx))) {
    throw new DomainError('forbidden', 'a hub or bin change needs every company in scope', {
      reason: 'hub_needs_all_companies',
    });
  }
}
