import { newId, type Principal } from '@shakti/contracts';
import { tierId } from '../../seeds/price-tiers';
import { asMigrator } from './index';
import {
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppCustomerFixture,
} from './whatsapp-fixture';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2): a customer a payment reminder can
// reach, their confirmed order and its payment milestones, and the company's `payment_due`
// template. Every amount and date here is a synthetic test value, never a client figure.

/** A customer of the company with a chat on its WhatsApp number and, unless told, a consent. */
export interface ReminderCustomer extends WhatsAppCustomerFixture {
  threadId: string;
}

export async function reminderCustomer(
  entityId: number,
  options: { consent?: boolean; optedOut?: boolean } = {},
): Promise<ReminderCustomer> {
  const channel = await whatsappChannel(entityId);
  const customer = await whatsappCustomer(entityId, { role: 'tele_caller_lc' });
  const threadId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                 opportunity_id, last_inbound_at, opted_out_at, created_by)
        values (${threadId}, ${entityId}, ${channel.channelId}, ${customer.waId},
                ${customer.accountId}, ${customer.phoneId}, ${customer.opportunityId}, now(),
                ${options.optedOut === true ? tx`now()` : null}, ${customer.owner.id})`;
      if (options.consent !== false) {
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${customer.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in',
                  'fn3-test', now() - interval '1 day', ${customer.owner.id})`;
      }
    }),
  );
  return { ...customer, threadId };
}

/**
 * A confirmed order of the customer (no lead, so its payments are read over the customer's
 * relationship in the company) and one payment milestone of it, due on a day.
 */
export interface DueMilestone {
  orderId: string;
  milestoneId: string;
}

export async function dueMilestone(
  customer: Pick<WhatsAppCustomerFixture, 'entityId' | 'accountId' | 'owner'>,
  options: {
    dueOn: string;
    amount?: string;
    paid?: string;
    loanGate?: 'none' | 'sanctioned' | 'disbursed';
    state?: 'pending' | 'due' | 'part_paid' | 'paid';
    orderState?: 'confirmed' | 'cancelled';
  },
): Promise<DueMilestone> {
  const orderId = newId();
  const milestoneId = newId();
  const amount = options.amount ?? '25000.00';
  const state = options.state ?? (options.paid === undefined ? 'due' : 'part_paid');
  const owner: Principal = customer.owner;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id,
                 place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, cancel_reason,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${orderId}, ${customer.entityId}, ${`FN3/SO/2098-99/${orderId.slice(-8)}`}, '2098-99',
                ${customer.accountId}, ${tierId('retail')}, '08', 'intra',
                ${options.orderState ?? 'confirmed'}, now(), ${owner.id},
                ${options.orderState === 'cancelled' ? 'fn3 test' : null}, ${amount}, 0, 0, 0, 0, 0,
                ${amount}, ${owner.id})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                 paid_amount, due_rule, loan_gate, state, due_on, created_by)
        values (${milestoneId}, ${customer.entityId}, ${orderId}, 1, 'advance', 'Advance', ${amount},
                ${options.paid ?? (state === 'paid' ? amount : '0')}, 'on_confirmation',
                ${options.loanGate ?? 'none'}, ${state},
                ${state === 'pending' ? null : options.dueOn}, ${owner.id})`;
    }),
  );
  return { orderId, milestoneId };
}

/**
 * The company's `payment_due` template, approved unless told, mapped and active: with the QR
 * code of the UPI link (an image header, five values) or plain (four values).
 */
export async function paymentDueTemplate(
  entityId: number,
  by: Principal,
  options: { withQr: boolean; status?: 'approved' | 'pending' },
): Promise<string> {
  const id = newId();
  const params = [
    'Order',
    'Payment',
    'Amount',
    'Due on',
    ...(options.withQr ? ['Pay by UPI'] : []),
  ];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into whatsapp_templates (id, entity_id, name, label, category, status, params, header, created_by)
        values (${id}, ${entityId}, ${`fn3_payment_due_${id.slice(-12)}`}, 'Payment due', 'utility',
                ${options.status ?? 'approved'}, ${tx.json(params)}, ${options.withQr ? 'image' : 'none'},
                ${by.id})`;
      await tx`insert into whatsapp_milestones (id, entity_id, milestone, template_id, is_active, created_by)
        values (${newId()}, ${entityId}, 'payment_due', ${id}, true, ${by.id})
        on conflict (entity_id, milestone)
        do update set template_id = excluded.template_id, is_active = true`;
    }),
  );
  return id;
}
