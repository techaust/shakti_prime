import type { HomePeopleDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homePeople(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomePeopleDto> {
  return Promise.reject(new Error('homePeople is not built'));
}
