/**
 * Haiku 4.5, the default for every agent and the Triage tier's model (BLUEPRINT §9.3, ADR 0011).
 * In a module of its own, so `AGENT_DEFAULTS` can name it without importing the price table,
 * which itself reads `AGENT_DEFAULTS`.
 */
export const DEFAULT_CLAUDE_MODEL = 'claude-haiku-4-5-20251001';
