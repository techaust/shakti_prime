/**
 * The everyday words that find a screen in the ⌘K palette besides its name (docs/08-design-system.md
 * §6), by menu entry or by palette entry of its own. They are what a person types, never shown, so
 * they are not in the message catalogue; they come with the palette when it is first opened and add
 * nothing to a page. Phrases a person would say, separated by commas; a plural needs no entry of
 * its own (`pageMatch()`). A name of the menu that is no screen's own name is among them.
 */
const WORDS: Readonly<Record<string, string>> = {
  home: 'dashboard, start, today, my work, task, to do, pending work, my target, briefing, morning briefing',
  inbox: 'suggestion, approval, approve, agent message, agent',
  leads:
    'enquiry, inquiry, prospect, follow up, follow-up, sales board, pipeline board, crm, lost lead, hot lead, lead stage',
  calling:
    'phone call, call list, cold call, dial, dialler, queue, callback, missed call, my call, call today, follow up call, late call, caller, call script, next lead',
  converting: 'convert, qualified lead, site visit, follow up',
  messages: 'whatsapp chat, chat, reply, conversation, sms',
  customers:
    'customer, client, farmer, dealer, contact, phone book, address, party, village, mobile, kisan, grahak',
  duplicates: 'duplicate, double entry, same customer, merge, repeated',
  quotes: 'new quote, make a quote, quotation, estimate, offer, price quote',
  orders:
    'sales order, new order, booking, proforma invoice, invoice, bill, sale, credit note, cancel order, held order, order on hold, billing',
  'dealer-credit': 'credit limit, credit days, dealer limit, outstanding, dealer outstanding, dues',
  targets:
    'sales target, goal, monthly target, achievement, leaderboard, sales report, set target, performance',
  converters: 'lead sharing, assign leads, who gets leads, handover, transfer lead, move lead',
  'leads-new':
    'add lead, add customer, new customer, new enquiry, create lead, new farmer, add farmer, naya lead, new client',
  'leads-walk-in':
    'counter customer, shop customer, showroom, visitor, new customer at the counter, counter sale, cash sale',
  knowledge: 'document, manual, brochure, datasheet, faq, files, policy, leaflet, catalogue file',
  'knowledge-playbook': 'rule, policy, instruction, how we work',
  ask: 'question, business question, ask a question, chat with data',
  voice: 'speak, microphone, mic, voice, teach',
  'price-master':
    'prices and items, price list, price master, rate list, rate, dealer price, retail price, mrp, price change, price increase, new price',
  catalogue:
    'prices and items, product, item, kit, model, specification, pump, panel, solar, item master, catalog, barcode',
  procurement:
    'procurement, purchase order, po, purchase, buying, vendor, supplier, goods received, grn, supplier rate, reorder, low stock, running low, vendor bill, reorder level, inward, vendor quotation, compare rate',
  'inventory-home': 'stock report, store, inventory report, warehouse report, godown report',
  'inventory-dispatch':
    'delivery, delivery challan, challan, transport, vehicle, eway bill, e-way bill, shipment, shipping, truck, packing, transporter, driver, courier, outward, loading, gadi',
  'inventory-returns':
    'returns and leftovers, return, goods return, sales return, faulty goods, send back, damaged goods, exchange',
  'inventory-surplus': 'returns and leftovers, surplus, leftover, scrap, extra material, offcut',
  'inventory-stock':
    'stock report, stok, inventory, quantity, available, serial number, stock transfer, move stock, material, low stock, barcode, serial no, availability',
  'inventory-hubs':
    'warehouse, godown, store location, rack, bin label, location, print label, qr code',
  'inventory-counts':
    'physical stock, stock check, stock taking, stocktake, audit, count sheet, barcode, scan, scanner',
  projects:
    'installation, site, site work, job, rooftop, visit, my visit, today visit, visit today, checklist, quality, material, site location, subsidy paper, late step, schedule, my schedule, site address, photo, survey, inspection, qc, complete, handover, crew, delay, delayed project, naksha',
  'projects-schedule':
    'site visit, engineer visit, calendar, appointment, survey, visit, field engineer, crew, my visit, today visit',
  'projects-approvals':
    'papers and approvals, customer paper, customer document, aadhaar, upload, check papers, drawing, wiring diagram, naksha, subsidy, pm surya ghar, portal application, electricity company, net metering, discom, feasibility, jvvnl, avvnl, jdvvnl, kusum, meter, sign off',
  'projects-cmc':
    'papers and approvals, maintenance, maintenance contract, amc, cmc, service contract, warranty contract',
  'inventory-valuation': 'stock value, inventory value, closing stock, stock report',
  'finance-ageing':
    'outstanding, overdue, unpaid invoice, invoice due, receivable, collection, pending payment, dues, udhaar, debtor, balance due, payment, cheque, ledger, customer ledger, late payment, ageing, aging, bakaya',
  'finance-job-costs': 'cost, costing, margin, profit, project cost, budget',
  reports:
    'report, stock report, sales report, download, excel, analysis, mis, figures, daily report, export, performance',
  'finance-expenses':
    'expense, claim, reimbursement, approve expense, petty cash, travel claim, claim to approve, kharcha',
  'inventory-warranty': 'warranty, claim, guarantee, repair, replacement, faulty pump, complaint',
  'hr-people':
    'hr, employee, staff, staff list, manager, worker, new employee, add employee, new staff, add staff, joining, new joining, resign, resignation, people who left, colleague, user, joinee, exit',
  'hr-phones':
    'staff phone, lost phone, stolen phone, sign out a phone, empty a phone, mobile, shakti field, field app',
  'hr-leave':
    'leave to decide, approve leave, leave request, leave approval, who is away, hr, absence, holiday, day off',
  'my-work': 'my day, to do, overview, mine',
  'my-leave':
    'hr, holiday, day off, apply leave, sick leave, casual leave, absence, vacation, chutti, half day, leave request, leave balance',
  'my-incentives': 'commission, bonus, earnings, my incentive, salary, tankha, vetan',
  'hr-attendance':
    'hr, check in, check out, my days, late, punch, present, absent, location, correction, attendance correction, late coming, haziri',
  'hr-attendance-team':
    'hr, team attendance, my team, who is present, absent, late, staff attendance, check in, punch, correction, late coming',
  'hr-incentives': 'commission, bonus, earnings, salary, tankha, vetan, confirm month',
  'hr-incentive-rules': 'commission, slab, bonus rule',
  'hr-salary-sheets':
    'payroll, pay, wages, salary, ca, chartered accountant, payslip, pay slip, salary slip, tankha, vetan',
  'my-expenses':
    'expense, claim, reimbursement, bill, receipt, petrol, travel, spend, money back, conveyance, bus ticket, taxi, food, fuel, bike, hotel, toll, kharcha, diesel',
  imports: 'upload, excel, spreadsheet, csv, bulk upload, load data',
  'admin-users':
    'team member, user, staff, employee, login, sign in, password, reset password, authenticator, remove person, people, account, suspend, block user',
  'admin-teams': 'group, team lead, callers of a team, no team',
  'admin-roles': 'permission, access, right, who can see',
  'admin-activity': 'audit, history, log, who changed, change history',
  'admin-integrations':
    'integration health, connection, whatsapp status, sync, not working, failed messages',
  'admin-agents': 'ai, assistant, bot, automatic, spending limit, ai cost, cost of ai',
  'settings-companies':
    'company, letterhead, logo, branding, bank details, gstin, company address, bank account',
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
  'tally-checks': 'tally work, tally, tally check, removed voucher, deleted voucher',
  reconciliation:
    'reconciliation, reconcile, tally work, tally, match payment, receipt, unmatched payment, invoice, voucher, bank, bank statement, receive payment, upi, cash book',
  'stock-valuation-checks':
    'stock check, tally work, tally stock, closing stock, stock value, month end',
  'settings-project-steps': 'step, installation step, workflow, project stage',
  'settings-checklists': 'checklist, quality, qc, inspection',
  'settings-payment-terms': 'advance, balance, payment term, instalment, credit days',
  'settings-lenders': 'bank, loan, finance scheme, financer, emi',
  'admin-privacy': 'data, consent, erase, delete customer data, grievance, complaint',
  // The palette's own screens, which the menu does not list (`OWN_SCREENS`).
  profile:
    'my account, change password, new password, forgot password, reset password, security, dark mode, dark theme, light theme, contrast, away, my phone, signed in, theme, my profile, my number, phone, log out, sign out, log off, sign off, my detail, mobile number, mobile no',
  help: 'guide, my guide, training, how to, manual, feedback, support, problem',
  'notification-settings': 'notification, alert, sound, reminder, bell, phone alert, mute',
  // The palette's actions (`PALETTE_ACTIONS`).
  'new-lead':
    'new lead, add lead, add customer, new customer, new enquiry, create lead, new farmer, add farmer, naya lead, new client',
  'walk-in':
    'counter customer, shop customer, showroom, visitor, new customer at the counter, counter sale, cash sale',
  'new-import': 'upload, bulk upload, load excel',
  invite: 'add user, new user, add staff, new staff, new employee, add employee, new login',
};

/** The phrases that find a screen or an action besides its name; none for one without any. */
export function wordsFor(id: string): readonly string[] {
  return WORDS[id]?.split(', ') ?? [];
}

/** Every id that has words, so a test can check each is a screen or an action. */
export const WORDED_IDS: readonly string[] = Object.keys(WORDS);
