import type { PermissionGrant } from './permissions';
import type { AgentRoleKey } from './roles';

/**
 * The seeded service principal of each agent (`principals.kind = agent`, docs/07-security.md §3.3).
 * The seed writes these rows and the agent runtime acts as them, so the two cannot differ.
 */
export const AGENT_PRINCIPAL_IDS: Record<AgentRoleKey, string> = {
  'agent:triage': '01990000-0000-7000-8000-000000000301',
  'agent:concierge': '01990000-0000-7000-8000-000000000302',
  'agent:copilot': '01990000-0000-7000-8000-000000000303',
  'agent:sizing': '01990000-0000-7000-8000-000000000304',
  'agent:orchestrator': '01990000-0000-7000-8000-000000000305',
  'agent:chief': '01990000-0000-7000-8000-000000000306',
};

/**
 * What each agent principal holds (docs/07-security.md §3.3), limited to keys in the catalogue. For
 * an agent, `own` is the one WhatsApp thread its run is bound to (`app.agent_thread_id`), and
 * nothing when the run is bound to none. The
 * seed writes these rows and the agent runtime builds its principal from the same list; no agent
 * ever holds a cost, admin or agent-control permission (the agent refusal sweep checks it).
 */
export const AGENT_MATRIX: Record<AgentRoleKey, readonly PermissionGrant[]> = {
  'agent:triage': [
    { key: 'crm.lead.read', scope: 'entity' },
    { key: 'crm.lead.write', scope: 'entity' },
    { key: 'crm.lead.assign', scope: 'entity' },
    { key: 'crm.lead.merge', scope: 'entity' },
  ],
  'agent:concierge': [
    { key: 'crm.lead.read', scope: 'own' },
    { key: 'crm.lead.write', scope: 'own' },
    { key: 'crm.account.read', scope: 'own' },
    { key: 'documents.write', scope: 'own' },
    // A3: an in-window reply it drafts; a person sends it (docs/03-roadmap-appendix/phase2.md §4).
    { key: 'messaging.send', scope: 'own' },
    // J9: its visit tool, which offers free times and records the customer's pick as a proposed
    // visit a person confirms (docs/03-roadmap-appendix/phase4.md §8.2).
    { key: 'projects.visit.propose', scope: 'own' },
  ],
  'agent:copilot': [
    { key: 'crm.lead.read', scope: 'entity' },
    { key: 'crm.lead.write', scope: 'entity' },
    { key: 'knowledge.vault.read.staff', scope: 'all' },
    // Its briefs and call summaries (docs/03-roadmap-appendix/phase2.md §4, §7.3).
    { key: 'agents.note.write', scope: 'entity' },
  ],
  'agent:sizing': [
    { key: 'pricing.read', scope: 'entity' },
    { key: 'inventory.stock.read', scope: 'entity' },
    { key: 'sales.quote.create', scope: 'entity' },
    // AG1: the lead it quotes and the lead's customer, which the quote reads with the lead
    // (docs/03-roadmap-appendix/phase6.md §4, ADR 0008, ADR 0020).
    { key: 'crm.lead.read', scope: 'entity' },
    { key: 'crm.account.read', scope: 'entity' },
  ],
  'agent:orchestrator': [
    { key: 'projects.read', scope: 'entity' },
    { key: 'projects.write', scope: 'entity' },
    { key: 'projects.schedule.write', scope: 'entity' },
    { key: 'documents.write', scope: 'entity' },
  ],
  'agent:chief': [
    { key: 'crm.lead.read', scope: 'entity' },
    { key: 'crm.account.read', scope: 'entity' },
    { key: 'projects.read', scope: 'entity' },
    { key: 'inventory.stock.read', scope: 'entity' },
    // AG3: the report and service figures it counts (phase6 §4, RP1a point 2) and its own
    // morning briefing (docs/runs/phase6/ag3-chief-of-staff.md points 3 and 7); never
    // `finance.read`, a cost or a rate permission.
    { key: 'reports.read', scope: 'entity' },
    { key: 'agents.briefing.write', scope: 'entity' },
  ],
};
