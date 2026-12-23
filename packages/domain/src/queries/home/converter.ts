import type { HomeQuotesTodayDto, HomeWaitingDto } from '@shakti/contracts';
import type { HomeCtx } from './waiting';

export function homeLeadsHandedOver(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeLeadsHandedOver is not built'));
}

export function homeQuotesToday(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeQuotesTodayDto> {
  return Promise.reject(new Error('homeQuotesToday is not built'));
}

export function homeQuotesUnanswered(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeQuotesUnanswered is not built'));
}

export function homeOrdersPaymentLate(
  _ctx: HomeCtx,
  _rawInput: unknown = {},
  _now: Date = new Date(),
): Promise<HomeWaitingDto> {
  return Promise.reject(new Error('homeOrdersPaymentLate is not built'));
}
