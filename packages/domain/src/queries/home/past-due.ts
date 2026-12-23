import type { HomePastDueDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homePastDue(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomePastDueDto> {
  return Promise.reject(new Error('homePastDue is not built'));
}
