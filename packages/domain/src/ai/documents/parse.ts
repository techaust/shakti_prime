import { DOCUMENT_KINDS, type DocumentClassification } from '@shakti/contracts';
import { z } from 'zod';
import { OTHER_KIND } from './prompt';

// The classifier's answer, held to a closed list and a number (J7, phase4 §7.5 point 2): the whole
// text must be one JSON object with exactly a kind of the list (or "other") and a confidence from
// 0 to 1. Anything else, an extra field, a note, prose around it, a kind not on the list, counts
// as "not sure" (null): no word the model writes is acted on.

const Answer = z
  .object({
    kind: z.enum([...DOCUMENT_KINDS, OTHER_KIND]),
    confidence: z.number().finite().min(0).max(1),
  })
  .strict();

/** A ```json fence around the object is the one wrapper allowed. */
const FENCED = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

export function parseDocumentClassification(text: string): DocumentClassification | null {
  const trimmed = text.trim();
  const body = FENCED.exec(trimmed)?.[1] ?? trimmed;
  if (!body.startsWith('{') || !body.endsWith('}')) return null;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const answer = Answer.safeParse(json);
  if (!answer.success || answer.data.kind === OTHER_KIND) return null;
  return { kind: answer.data.kind, confidence: answer.data.confidence };
}
