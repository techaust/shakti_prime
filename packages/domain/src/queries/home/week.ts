import type { HomeWeekDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeWeek(_ctx: HomeCtx, _now: Date = new Date()): Promise<HomeWeekDto> {
  return Promise.reject(new Error('homeWeek is not built'));
}
