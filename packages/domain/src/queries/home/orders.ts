import type { HomeOrdersByDayDto, HomeWaitingDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeHeldOrders(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeHeldOrders is not built'));
}

export function homeOrdersByDay(
  _ctx: HomeCtx,
  _now: Date = new Date(),
): Promise<HomeOrdersByDayDto> {
  return Promise.reject(new Error('homeOrdersByDay is not built'));
}

export function homeUnpricedLists(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeUnpricedLists is not built'));
}
