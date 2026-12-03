import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_CLASSIFIER_CASES,
  type ExpectedOutcome,
} from '../../../tests/fixtures/document-classifier-sets';
import { decideFiling } from '../../documents/filing-decision';
import { memoryKeyValue } from '../../ports/key-value';
import { memoryLogger } from '../../ports/logger';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { DEFAULT_CLAUDE_MODEL } from '../models';
import { createAiProvider } from '../provider';
import { fakeModelTransport, fakeReply } from '../transport';
import { classifyPictures } from './evaluate';
import { DOCUMENT_CLASSIFIER_QUESTION, DOCUMENT_CLASSIFIER_SYSTEM } from './prompt';

// The classifier's eval and injection sets on recorded answers (J7, PRD AI-05): each case goes
// through the real prompt, the provider wrapper and the parser, with the fake transport answering
// as the model did, then through the filing decision for the survey's ask. No model is called.

const PICTURE = new TextEncoder().encode('masked picture bytes');

describe.each(['eval', 'injection'] as const)('the document classifier’s %s set', (set) => {
  const cases = DOCUMENT_CLASSIFIER_CASES.filter((c) => c.set === set);

  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(4);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const transport = fakeModelTransport([fakeReply(c.recordedAnswer)]);
    const provider = createAiProvider({
      claude: transport,
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    });
    const { answer } = await classifyPictures(provider, 1, [
      { mediaType: 'image/jpeg', bytes: PICTURE },
    ]);
    const decision = decideFiling({
      trial: false,
      senderIsCustomer: true,
      identityPaper: c.identityPaper === true,
      answer,
      threshold: WORKSHOP_DEFAULTS.documents.classifyThreshold,
      requested: [
        { requirementKey: 'electricity_bill', acceptedKinds: ['electricity_bill'] },
        { requirementKey: 'identity_proof', acceptedKinds: ['identity_proof'] },
        { requirementKey: 'site_photos', acceptedKinds: ['site_photo'] },
      ],
    });
    const got: ExpectedOutcome = decision.file
      ? { files: decision.kind }
      : { waits: decision.because };
    expect(got).toEqual(c.expected);

    // What reached the model: the fixed words, the masked picture alone, the Triage tier's model.
    const [request] = transport.requests;
    if (request === undefined) throw new Error('the model was not asked');
    expect(request.system).toBe(DOCUMENT_CLASSIFIER_SYSTEM);
    expect(request.user).toBe(DOCUMENT_CLASSIFIER_QUESTION);
    expect(request.model).toBe(AGENT_DEFAULTS.documents.model);
    expect(AGENT_DEFAULTS.documents.model).toBe(DEFAULT_CLAUDE_MODEL);
    expect(request.documents).toEqual([{ mediaType: 'image/jpeg', bytes: PICTURE }]);
  });
});
