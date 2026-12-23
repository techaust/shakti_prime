import type {
  HomeCallbacksDto,
  HomeFirstCallsDto,
  HomeTeamCallbacksDto,
  HomeWaitingDto,
} from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeCallbacks(_ctx: HomeCtx, _now: Date = new Date()): Promise<HomeCallbacksDto> {
  return Promise.reject(new Error('homeCallbacks is not built'));
}

export function homeTeamCallbacks(
  _ctx: HomeCtx,
  _now: Date = new Date(),
): Promise<HomeTeamCallbacksDto> {
  return Promise.reject(new Error('homeTeamCallbacks is not built'));
}

export function homeChatsWaiting(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeChatsWaiting is not built'));
}

export function homeLateFirstCalls(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeFirstCallsDto> {
  return Promise.reject(new Error('homeLateFirstCalls is not built'));
}

export function homeLeadsWithoutOwner(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeLeadsWithoutOwner is not built'));
}
