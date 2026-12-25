/**
 * The everyday words that find a screen in the ⌘K palette besides its name (docs/08-design-system.md
 * §6), by menu entry or by palette entry of its own. They are what a person types, never shown, so
 * they are not in the message catalogue; they come with the palette when it is first opened and add
 * nothing to a page. Phrases a person would say, separated by commas; a plural needs no entry of
 * its own (`pageMatch()`).
 */
const WORDS: Readonly<Record<string, string>> = {
  home: 'dashboard, start, today, my work',
  inbox: 'suggestion, approval, approve, agent message',
  leads: 'enquiry, inquiry, prospect, follow up, follow-up, sales board, pipeline board, crm',
  calling: 'phone call, call list, cold call, dial, dialler, queue',
  converting: 'convert, qualified lead, site visit, follow up',
  messages: 'whatsapp chat, chat, reply, conversation, sms',
  customers: 'customer, client, farmer, dealer, contact, phone book, address, party',
  duplicates: 'duplicate, double entry, same customer, merge, repeated',
  quotes: 'new quote, make a quote, quotation, estimate, offer, price quote',
  orders:
    'sales order, new order, booking, proforma invoice, invoice, bill, sale, credit note, cancel order',
  'dealer-credit': 'credit limit, credit days, dealer limit, outstanding, dealer outstanding, dues',
  targets: 'sales target, goal, monthly target, achievement',
  converters: 'lead sharing, assign leads, who gets leads, handover',
  'leads-new': 'add lead, add customer, new customer, new enquiry, create lead',
  'leads-walk-in':
    'counter customer, shop customer, showroom, visitor, new customer at the counter',
  knowledge: 'document, manual, brochure, datasheet, faq, files',
  'knowledge-playbook': 'rule, policy, instruction, how we work',
  ask: 'question, business question, ask a question, chat with data',
  voice: 'speak, microphone, mic, voice, teach',
  'price-master': 'price list, price master, rate list, rates, dealer price, retail price, mrp',
  catalogue: 'product, item, kit, model, specification, pump, panel, solar, item master, catalog',
  procurement:
    'purchase order, po, purchase, buying, vendor, supplier, goods received, grn, supplier rate',
  'inventory-home': 'stock report, store, inventory report, warehouse report, godown report',
  'inventory-dispatch':
    'delivery, delivery challan, challan, transport, vehicle, eway bill, e-way bill, shipment, shipping, truck, packing',
  'inventory-returns': 'return, goods return, sales return, faulty goods, send back',
  'inventory-surplus': 'surplus, leftover, scrap, extra material, offcut',
  'inventory-stock':
    'stock report, inventory, quantity, available, serial number, stock transfer, move stock, material',
  'inventory-hubs': 'warehouse, godown, store location, rack, bin label, location',
  'inventory-counts': 'physical stock, stock check, stock taking, stocktake, audit, count sheet',
  projects: 'installation, site, site work, job, rooftop',
  'projects-schedule':
    'site visit, engineer visit, calendar, appointment, survey, visit, field engineer',
  'projects-approvals':
    'customer paper, customer document, aadhaar, check papers, subsidy, pm surya ghar, portal application, electricity company, net metering, discom, sign off',
  'projects-cmc': 'maintenance, maintenance contract, amc, service contract, warranty contract',
  'inventory-valuation': 'stock value, inventory value, closing stock, stock report',
  'finance-ageing':
    'outstanding, overdue, unpaid invoice, invoice due, receivable, collection, pending payment, dues, udhaar, debtor, balance due, payment, ageing',
  'finance-job-costs': 'cost, costing, margin, profit, project cost, budget',
  reports: 'report, stock report, sales report, download, excel, analysis, mis, figures',
  'finance-expenses': 'expense, claim, reimbursement, approve expense, petty cash, travel claim',
  'inventory-warranty': 'warranty, claim, guarantee, repair, replacement, faulty pump, complaint',
  'hr-people': 'hr, employee, staff, staff list, manager, worker',
  'hr-phones':
    'lost phone, stolen phone, sign out a phone, empty a phone, mobile, shakti field, field app',
  'hr-leave': 'hr, approve leave, who is away, absence, holiday, day off',
  'my-work': 'my day, to do, overview, mine',
  'my-leave': 'hr, holiday, day off, apply leave, sick leave, casual leave, absence, vacation',
  'my-incentives': 'commission, bonus, earnings, my incentive, salary',
  'hr-attendance': 'hr, check in, check out, my days, late, punch, present, absent',
  'hr-attendance-team': 'hr, who is present, absent, late, staff attendance, check in, punch',
  'hr-incentives': 'commission, bonus, earnings, salary, confirm month',
  'hr-incentive-rules': 'commission, slab, bonus rule',
  'hr-salary-sheets': 'payroll, pay, wages, salary, ca, chartered accountant',
  'my-expenses':
    'expense, claim, reimbursement, bill, receipt, petrol, travel, spend, money back, conveyance',
  imports: 'upload, excel, spreadsheet, csv, bulk upload, load data',
  'admin-users':
    'team member, user, staff, employee, login, sign in, password, reset password, authenticator, remove person, people, account',
  'admin-teams': 'group, team lead, callers of a team, no team',
  'admin-roles': 'permission, access, right, who can see',
  'admin-activity': 'audit, history, log, who changed, change history',
  'admin-integrations': 'connection, whatsapp status, sync, not working, failed messages',
  'admin-agents': 'ai, assistant, bot, automatic, spending limit',
  'settings-companies': 'company, letterhead, logo, branding, bank details, gstin, company address',
  'settings-pipelines': 'stage, lead stage, hours with a caller',
  'settings-call-results': 'call outcome, lead score, number key, disposition',
  'settings-referrals': 'referral, partner, commission, referral code',
  'settings-lead-sources': 'facebook, google, website form, advertisement, campaign, source',
  'settings-tax': 'gst, tax rates, hsn, gst rate, rates',
  'hr-shifts': 'working hours, timing, office time, duty, weekly off',
  'hr-holidays': 'holiday, holiday list, festival, calendar, office closed',
  'hr-leave-types': 'leave type, casual leave, sick leave, leave balance',
  'hr-offices': 'office location, branch, check in place, attendance location',
  'settings-whatsapp-templates':
    'whatsapp message, whatsapp template, message template, template, sms',
  'settings-document-requirements':
    'document requirement, needed documents, required papers, paper list',
  'admin-tally': 'tally, accounts software, connector, sync',
  'tally-checks': 'tally, tally check, removed voucher, deleted voucher',
  reconciliation:
    'reconciliation, reconcile, tally, match payment, receipt, unmatched payment, invoice, voucher, bank',
  'stock-valuation-checks': 'stock check, tally stock, closing stock, stock value, month end',
  'settings-project-steps': 'step, installation step, workflow, project stage',
  'settings-checklists': 'checklist, quality, qc, inspection',
  'settings-payment-terms': 'advance, balance, payment term, instalment, credit days',
  'settings-lenders': 'bank, loan, finance scheme, financer, emi',
  'admin-privacy': 'data, consent, erase, delete customer data, grievance, complaint',
  // The palette's own screens, which the menu does not list (`OWN_SCREENS`).
  profile: 'my account, dark mode, dark theme, light theme, contrast, away, my phone, signed in',
  'change-password': 'password, new password, forgot password, reset password, security',
  'notification-settings': 'notification, alert, sound, reminder, bell, phone alert, mute',
  // The palette's actions (`PALETTE_ACTIONS`).
  'new-lead': 'add lead, add customer, new customer, new enquiry, create lead',
  'new-import': 'upload, bulk upload, load excel',
  invite: 'add user, new user, add staff, new staff, new employee, add employee, new login',
};

/** The phrases that find a screen or an action besides its name; none for one without any. */
export function wordsFor(id: string): readonly string[] {
  return WORDS[id]?.split(', ') ?? [];
}

/** Every id that has words, so a test can check each is a screen or an action. */
export const WORDED_IDS: readonly string[] = Object.keys(WORDS);
