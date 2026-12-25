/**
 * What a suggestion of an assistant says in words about a person, by the kind of action: the keys
 * of its input (`agent_actions.input_json`, and `decided_input_json` for what a person changed)
 * that go when the person's records are removed (docs/runs/phase7/fu-erase-assistants.md, point 2).
 * `words` holds what somebody wrote or read of the person, their figures and consumer number among
 * it; `codes` holds ids, times, choices from a list and numbers of the assistant's own making.
 *
 * Every key of every kind's input is in one of the two: `packages/domain/src/privacy/
 * assistant-words.test.ts` walks the inputs, so a new kind of action, or a new key, fails until it
 * takes its place. The database's own list (`app.assistant_word_keys()`) is `ASSISTANT_WORD_KEYS`,
 * which `packages/db/tests/security/assistant-words.test.ts` holds to it.
 */
export interface AssistantWordsEntry {
  readonly words: readonly string[];
  readonly codes: readonly string[];
}

export const ASSISTANT_WORDS: Readonly<Record<string, AssistantWordsEntry>> = {
  'crm.task.create': {
    words: ['title'],
    codes: ['entityId', 'opportunityId', 'kind', 'dueAt', 'assigneeId'],
  },
  'crm.lead.qualification.set': { words: ['facts'], codes: ['entityId', 'opportunityId'] },
  'messaging.template.request': {
    words: [],
    codes: ['entityId', 'opportunityId', 'occasion', 'quoteId', 'templateName'],
  },
  // `seen` is the person's press; no draft has a page. It holds an id here, and keys of papers below.
  'crm.opportunity.assign': {
    words: [],
    codes: ['entityId', 'opportunityId', 'ownerId', 'seen'],
  },
  'crm.duplicate.suggest': {
    words: [],
    codes: ['entityId', 'opportunityId', 'otherOpportunityId'],
  },
  'messaging.reply.send': {
    words: ['body'],
    codes: ['entityId', 'threadId', 'accountId', 'readMessageId'],
  },
  'projects.slot.propose': {
    words: [],
    codes: ['entityId', 'projectId', 'milestoneId', 'engineerId', 'crewId', 'startsAt', 'endsAt'],
  },
  'documents.request.create': { words: [], codes: ['entityId', 'projectId', 'stepKey', 'seen'] },
  'projects.sla.alert': { words: [], codes: ['entityId', 'projectId', 'milestoneId'] },
  'sales.quote.create': {
    words: [],
    codes: ['entityId', 'opportunityId', 'scheme', 'lines', 'sizingId', 'seen'],
  },
  'triage.pipeline.choose': {
    words: ['note'],
    codes: ['entityId', 'opportunityId', 'pipelineKey'],
  },
  'triage.score.adjust': {
    words: ['note'],
    codes: ['entityId', 'opportunityId', 'adjustment', 'score'],
  },
  // It is never filed: its input accepts nothing (`chief_briefings` holds what it writes).
  'agents.briefing.compose': { words: [], codes: [] },
};

/** Every key that holds words, once, in order. */
export const ASSISTANT_WORD_KEYS: readonly string[] = [
  ...new Set(Object.values(ASSISTANT_WORDS).flatMap((e) => e.words)),
].sort();

/**
 * A suggestion's values as the Activity log may keep them: the ids, times and choices, and the
 * names of the fields left out of it (`leftOut`), never what was written in them.
 */
export function withoutAssistantWords(
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const leftOut = ASSISTANT_WORD_KEYS.filter((key) => Object.hasOwn(values, key));
  const kept = Object.entries(values).filter(([key]) => !leftOut.includes(key));
  return { ...Object.fromEntries(kept), ...(leftOut.length === 0 ? {} : { leftOut }) };
}
