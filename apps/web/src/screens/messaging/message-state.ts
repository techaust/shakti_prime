import type {
  WhatsAppMilestone,
  WhatsAppTemplateDto,
  WhatsAppTemplateSettingsDto,
} from '@shakti/contracts';
import { WHATSAPP_LIVE_MILESTONE_VALUES } from '../contract-values';

/** The messages a company sends by itself, one for each update a customer gets. */
export type CustomerMessage = keyof typeof WHATSAPP_LIVE_MILESTONE_VALUES;
export const CUSTOMER_MESSAGES = Object.keys(WHATSAPP_LIVE_MILESTONE_VALUES) as CustomerMessage[];

/** The message of an address; anything else there is none. */
export function customerMessage(value: string): CustomerMessage | undefined {
  return CUSTOMER_MESSAGES.find((message) => message === value);
}

/**
 * Whether a message reaches customers: it goes out, somebody switched it off, or it is held because
 * it has no template, or one WhatsApp has not approved, has refused, or has stopped since.
 */
export type MessageState = 'on' | 'off' | 'none' | 'waiting' | 'refused' | 'stopped';

const BY_REVIEW = {
  approved: 'on',
  pending: 'waiting',
  rejected: 'refused',
  paused: 'stopped',
  disabled: 'stopped',
} as const satisfies Record<WhatsAppTemplateDto['status'], MessageState>;

/** One message of a company: its template, if it has one, and whether it goes out. */
export interface CompanyMessage<T extends WhatsAppTemplateDto = WhatsAppTemplateDto> {
  message: CustomerMessage;
  template: T | undefined;
  isActive: boolean;
  state: MessageState;
}

type Settings = Pick<WhatsAppTemplateSettingsDto, 'templates' | 'milestones'>;

export function companyMessage(
  settings: Settings,
  entityId: number,
  message: WhatsAppMilestone & CustomerMessage,
): CompanyMessage<Settings['templates'][number]> {
  const set = settings.milestones.find((m) => m.entityId === entityId && m.milestone === message);
  const template = settings.templates.find((t) => t.id === set?.templateId);
  const state =
    set?.isActive === false ? 'off' : template === undefined ? 'none' : BY_REVIEW[template.status];
  return { message, template, isActive: set?.isActive ?? true, state };
}

export function companyMessages(settings: Settings, entityId: number) {
  return CUSTOMER_MESSAGES.map((message) => companyMessage(settings, entityId, message));
}

/** Held against somebody's wish: one that was switched off is their own choice. */
export function isHeld({ state }: Pick<CompanyMessage, 'state'>): boolean {
  return state !== 'on' && state !== 'off';
}
