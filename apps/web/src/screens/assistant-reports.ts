// The addresses the assistants' five reports had, and the page each opens now
// (docs/runs/phase7/vs-settings-systems.md point 6). Read by `next.config.ts`, which carries the rest
// of the address over: `?company=`, `from` and `to`. On its own, so that the configuration loads no
// other module.

const record = (slug: string) => `/admin/agents/${slug}?view=record`;

/** Not permanent, so a browser never keeps the answer of an address that may serve again. */
export const ASSISTANT_REPORTS = [
  { source: '/admin/agents/shadow', destination: record('lead-sorting'), permanent: false },
  { source: '/admin/agents/concierge', destination: record('whatsapp-replies'), permanent: false },
  { source: '/admin/agents/copilot', destination: record('call-notes'), permanent: false },
  { source: '/admin/agents/sizing', destination: record('draft-quotes'), permanent: false },
  {
    source: '/admin/agents/orchestrator',
    destination: record('project-follow-up'),
    permanent: false,
  },
] as const;
