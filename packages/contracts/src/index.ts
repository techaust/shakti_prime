export * from './changed-meanwhile';
export * from './errors';
export * from './changed-meanwhile';
export * from './as-read';
// What a comma in a number means, for a file people bring and for the phone; the browser has its own copy.
export * from './commas';
export * from './ids';
export * from './permissions';
export * from './roles';
export * from './principal';
export * from './system-principal';
export * from './agent-principals';
export * from './paper-gaps';
export * from './agents';
// G6: the live-model eval runs' cap, pass rule and summary lines.
export * from './agent-evals';
// G6: the runs and traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10).
export * from './agent-traces';
export * from './triage';
export * from './copilot';
// AG3: the Chief of Staff's morning briefing.
export * from './chief';
export * from './concierge';
// G2 shadow review pack
export * from './shadow-pack';
export * from './knowledge';
export * from './roman-script';
export * from './playbook';
export * from './whatsapp';
export * from './ask';
export * from './auth/enums';
export * from './audit/audit';
export * from './crm/enums';
export * from './crm/config';
export * from './crm/phone';
export * from './crm/sizing';
export * from './catalogue/enums';
export * from './catalogue/specs';
// H1 stock ledger
export * from './inventory/enums';
export * from './inventory/stock';
// H3 stock counts
export * from './inventory/counts';
// R3 warranty claims and supplier returns.
export * from './inventory/warranty';
// H2 reservations and availability
export * from './inventory/reservations';
// Q1 labels
export * from './inventory/labels';
// D2 dispatch, challans and the e-way bill gate
export * from './inventory/dispatch';
// R2 returns and the surplus pool
export * from './inventory/returns';
// H4 the Inventory home, stock reports and serials in ⌘K
export * from './inventory/reports';
// J8 DCR/ALMM and loan gates on dispatch
export * from './inventory/dcr';
// vs-stock: the stock, dispatch and count screens' reads
export * from './inventory/stock-work';
export * from './inventory/dispatch-work';
export * from './inventory/count-work';
// vs-returns: the returns, leftovers and warranty claims screens' reads
export * from './inventory/return-work';
export * from './inventory/claim-work';
export * from './catalogue/serial-pattern';
// HR1 people and leave
export * from './hr/enums';
export * from './hr/people';
export * from './hr/leaving';
export * from './hr/leave';
export * from './hr/screens';
// F4 attendance (docs/03-roadmap-appendix/phase4.md §8.5).
export * from './hr/attendance';
// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3).
export * from './hr/incentives';
// HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4).
export * from './hr/attendance-review';
// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1).
export * from './hr/salary-sheets';
// HR's settings pages (docs/03-roadmap-appendix/phase5.md §5).
export * from './hr/settings-screens';
// My work and people (docs/runs/phase7/vs-people.md).
export * from './hr/people-reads';
export * from './numbering/document-no';
export * from './tax/engine';
export * from './tax/gstin';
export * from './dto/entity';
export * from './dto/lead';
export * from './dto/board';
export * from './dto/converting';
export * from './dto/lead-list';
export * from './dto/customer-list';
export * from './dto/customer-page';
export * from './dto/lead-page';
export * from './dto/item';
export * from './dto/price';
export * from './dto/price-views';
export * from './dto/dealer-standings';
export * from './dto/catalogue';
export * from './dto/user';
export * from './dto/people';
export * from './dto/team';
export * from './dto/role';
export * from './dto/reads';
export * from './dto/list-sort';
export * from './dto/search';
export * from './dto/record-place';
export * from './dto/sizing';
export * from './dto/quote';
export * from './dto/quote-lead';
// AG1: the Sizing & Quote agent's suggestion as the Inbox and the builder read it.
export * from './dto/quote-suggestion';
export * from './dto/order-record';
export * from './dto/last-change';
export * from './dto/press-outcome';
export * from './dto/sales-order';
// An order without its prices, for whoever dispatches it.
export * from './dto/order-without-prices';
export * from './dto/home';
export * from './dto/home-day';
export * from './dto/home-work';
export * from './commands/org/update-entity';
export * from './commands/crm/create-lead';
export * from './commands/crm/opportunity';
export * from './commands/crm/sizing';
export * from './dto/customer';
export * from './commands/org/update-entity';
export * from './commands/org/channels';
export * from './commands/calls/dial';
export * from './commands/calls/inbound';
export * from './commands/messaging/whatsapp';
export * from './commands/messaging/concierge';
// W2 media retention.
export * from './commands/messaging/media-retention';
export * from './commands/messaging/voice-notes';
export * from './commands/calls/provider-calls';
export * from './commands/crm/create-lead';
export * from './commands/crm/opportunity';
export * from './commands/crm/config';
export * from './commands/crm/tasks';
export * from './commands/crm/tags';
export * from './commands/crm/customer';
export * from './commands/crm/calls';
export * from './crm/duplicates';
export * from './commands/crm/duplicates';
export * from './commands/crm/handover';
export * from './commands/crm/retention';
export * from './commands/crm/ingest';
export * from './commands/crm/ingest-sources';
export * from './commands/pricing/set-price';
export * from './commands/pricing/price-lists';
export * from './commands/catalogue/items';
export * from './commands/tax/set-tax';
export * from './commands/admin/users';
export * from './commands/admin/roles';
export * from './commands/admin/teams';
// F1 field app foundation.
export * from './commands/admin/feature-flags';
export * from './commands/field/devices';
export * from './commands/profile/set-theme';
export * from './commands/profile/set-contrast';
export * from './commands/profile/saved-views';
export * from './commands/profile/sign-ins';
export * from './commands/realtime/issue-token';
export * from './commands/platform/probe';
export * from './commands/print/print';
export * from './commands/sales/quotes';
export * from './commands/sales/orders';
export * from './commands/sales/targets';
export * from './commands/sales/targets-grid';
export * from './imports/enums';
export * from './commands/imports/jobs';
export * from './commands/imports/rows';
export * from './commands/imports/purge';
export * from './dto/import';
export * from './dto/file';
export * from './commands/files/uploads';
export * from './commands/files/unnamed';
export * from './api/error';
export * from './api/health';
export * from './api/workers';
export * from './api/worker-jobs';
export * from './api/messaging';
export * from './api/admin-integrations';
export * from './api/common';
export * from './api/mobile-auth';
export * from './api/me';
export * from './api/realtime';
export * from './api/voice';
export * from './commands/voice/sessions';
export * from './commands/voice/stop';
export * from './voice-spend';
// VC1 Voice Command mode
export * from './commands/voice/commands';
export * from './commands/voice/links';
export * from './api/sync';
export * from './api/sync-records';
export * from './api/sync-refusals';
// G4: what waits on a phone, sent with every pull.
export * from './api/field-status';
export * from './api/files';
export * from './api/attendance';
export * from './api/expenses';
export * from './api/ingest';
export * from './api/webhooks-meta';
export * from './api/webhooks-google';
export * from './api/webhooks-exotel';
export * from './api/webhooks-livekit';
export * from './api/connector';
export * from './api/endpoints';
export * from './events/catalogue';
export * from './templates/index';
export * from './templates/voice-prompts';
export * from './notifications';
export * from './commands/webhooks/inbox';
// U1 vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3).
export * from './procurement/index';
// J3 customer documents and requirements (docs/03-roadmap-appendix/phase4.md §6.3).
export * from './documents/index';
// J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5).
export * from './documents/collection';
// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3).
export * from './commands/tally/ingest';
export * from './commands/tally/connectors';
// TC4 the connector's releases
export * from './commands/tally/releases';
// FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
export * from './finance/index';
// J1 projects and the standard flow (docs/03-roadmap-appendix/phase4.md §5, §6.1).
export * from './projects/index';
// J2 customer loans
export * from './crm/loans';
// HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4).
export * from './help';
// DP1 privacy rights requests and incidents (docs/runs/phase7/dp1-privacy-rights.md).
export * from './privacy/index';
// DP1b: the privacy coverage register (docs/runs/phase7/dp1b-privacy-coverage.md).
export * from './privacy/coverage';
// Whose a record is on a customer several people share (docs/runs/phase7/fu-erase-own.md).
export * from './privacy/items';
export * from './privacy/shared';
export * from './privacy/assistant-words';
export * from './privacy/copy-and-erasure';
// RP1a the report library and its home figures (docs/03-roadmap-appendix/phase6.md §5).
export * from './reports/index';
