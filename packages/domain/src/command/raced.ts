import type { DomainError } from '@shakti/contracts';
import type { CommandContext } from './context';
import { translateDatabaseError } from './run-command';

/**
 * Runs `work`, which writes what the database holds to one at a time (`constraint`: a unique index,
 * or a definer's own refusal by that name). When somebody else's write came first, only `work` is
 * taken back and `refusal` reads what they left, so the person is told by whom and what it is now.
 */
export async function raced<T>(
  ctx: Pick<CommandContext, 'savepoint'>,
  constraint: string,
  work: () => Promise<T>,
  refusal: () => Promise<DomainError>,
): Promise<T> {
  try {
    return await ctx.savepoint(() => work());
  } catch (error) {
    const failure = translateDatabaseError(error, constraint);
    const named = (failure as Partial<DomainError>).details?.constraint;
    if (named !== constraint) throw error;
    throw await refusal();
  }
}
