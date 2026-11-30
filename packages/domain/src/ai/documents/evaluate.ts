import type { DocumentClassification } from '@shakti/contracts';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type { AiProvider } from '../provider';
import type { ModelDocument } from '../transport';
import { parseDocumentClassification } from './parse';
import { buildDocumentClassifierPrompt } from './prompt';

/** The purpose a document's classification is counted under. */
export const DOCUMENT_CLASSIFY_PURPOSE = 'document_classify';

/** The cap the classifier's calls are held to: its own, for the group. */
export const DOCUMENT_CLASSIFY_CAPS = [
  { paise: AGENT_DEFAULTS.documents.dailyCapPaise, entityId: null },
] as const;

/**
 * One classification (J7): the fixed prompt and the masked pictures, through the provider wrapper
 * (its timeout, retries, breaker and the classifier's own daily cap), and the answer held to the
 * closed list and 0 to 1, on the Triage tier's model that `AGENT_DEFAULTS.documents` names. CI runs it on the fake transport with the recorded answers of the eval and injection sets.
 */
export async function classifyPictures(
  provider: AiProvider,
  entityId: number,
  pictures: readonly ModelDocument[],
): Promise<{ text: string; answer: DocumentClassification | null }> {
  const prompt = buildDocumentClassifierPrompt();
  const reply = await provider.complete({
    agent: AGENT_DEFAULTS.documents.spendName,
    purpose: DOCUMENT_CLASSIFY_PURPOSE,
    model: AGENT_DEFAULTS.documents.model,
    entityId,
    caps: DOCUMENT_CLASSIFY_CAPS,
    system: prompt.system,
    question: prompt.question,
    documents: pictures,
    maxTokens: prompt.maxTokens,
    totalTimeoutMs: AGENT_DEFAULTS.documents.totalTimeoutMs,
  });
  return { text: reply.text, answer: parseDocumentClassification(reply.text) };
}
