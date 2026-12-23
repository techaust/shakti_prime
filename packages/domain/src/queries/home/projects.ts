import type { HomeOwnVisitsDto, HomeVisitsDto, HomeWaitingDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeLateProjects(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeLateProjects is not built'));
}

export function homeVisits(_ctx: HomeCtx, _now: Date = new Date()): Promise<HomeVisitsDto> {
  return Promise.reject(new Error('homeVisits is not built'));
}

export function homeOwnVisits(_ctx: HomeCtx, _now: Date = new Date()): Promise<HomeOwnVisitsDto> {
  return Promise.reject(new Error('homeOwnVisits is not built'));
}
