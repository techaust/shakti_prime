import type { HomeDispatchesDto, HomeWaitingDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeDispatches(_ctx: HomeCtx, _now: Date = new Date()): Promise<HomeDispatchesDto> {
  return Promise.reject(new Error('homeDispatches is not built'));
}

export function homeDispatchesWithoutEway(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeDispatchesWithoutEway is not built'));
}

export function homeDispatchesToCollect(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeDispatchesToCollect is not built'));
}

export function homePurchaseOrdersToApprove(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homePurchaseOrdersToApprove is not built'));
}
