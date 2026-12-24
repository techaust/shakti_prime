// How far the nearest passage lies from real, off-topic and nonsense questions: `pnpm --filter
// @shakti/domain exec tsx tests/spike/knowledge-floor.ts`. It is what `KNOWLEDGE_FARTHEST_MATCH`
// (`src/knowledge/search.ts`) is set from. Without `VOYAGE_API_KEY` it measures the stand-in
// embedding, which only counts shared words; with the key it measures the real model, one call for
// the passages and one for the questions, and the constant must be set again from that. Prints each
// question's nearest passage by cosine distance and each group's range. Every text is synthetic.
// No database. Not part of CI.
import { fakeModelTransport, type EmbeddingTransport } from '../../src/ai/transport';
import { DEFAULT_EMBEDDING_MODEL } from '../../src/ai/models';
import { vendorTransports } from '../../src/ai/env';
import { KNOWLEDGE_FARTHEST_MATCH } from '../../src/knowledge/search';

const PASSAGES = [
  'Clean the solar panels every two weeks with plain water and a soft cloth.',
  'Before the monsoon, check that the cable joints at the borewell are dry and tight.',
  'Run the drip line for twenty minutes at sunrise and flush the filters once a month.',
  'A 5 HP submersible pump suits a borewell of 180 feet with a 4 inch casing.',
  'The farmer gives the land record, a bank passbook copy and a photograph with the subsidy form.',
  'The pump controller shows a red light when the borewell runs dry. Wait thirty minutes, then start it again.',
  'Warranty on the motor is counted from the day the pump is handed over to the customer.',
  'Do not promise a delivery date before the store manager has reserved the stock.',
  'For a rooftop system, the electricity company installs the net meter after its inspection.',
  'A dealer pays the full amount in advance unless Accounts has agreed credit terms.',
];

const REAL = [
  'how often to clean the panels',
  'which pump for a 180 feet borewell',
  'documents needed for subsidy',
  'red light on the controller',
  'when does the motor warranty start',
  'who installs the net meter',
  'dealer credit terms',
  'drip line running time',
  'can I promise a delivery date',
  'what to check before the monsoon',
];
const OFF_TOPIC = [
  'best recipe for mango pickle',
  'cricket score yesterday',
  'flight tickets to Dubai',
  'who won the football world cup',
];
const NONSENSE = [
  'xqzv blorptang wibblefrotz',
  'asdf qwer zxcv',
  'florbin grumpleskate zindle',
  'zzzz',
];

const distance = (a: readonly number[], b: readonly number[]): number => {
  let dot = 0;
  for (const [i, x] of a.entries()) dot += x * (b[i] ?? 0);
  return 1 - dot / (Math.hypot(...a) * Math.hypot(...b));
};

const voyage: EmbeddingTransport | undefined = vendorTransports(process.env).voyage;
const transport = voyage ?? fakeModelTransport();
const embed = async (texts: string[], inputType: 'query' | 'document') =>
  (
    await transport.embed(
      { model: DEFAULT_EMBEDDING_MODEL, texts, inputType },
      AbortSignal.timeout(30_000),
    )
  ).vectors;

const passages = await embed(PASSAGES, 'document');
process.stdout.write(`${voyage === undefined ? 'the stand-in embedding' : 'the real model'}\n`);
for (const [group, questions] of Object.entries({ REAL, OFF_TOPIC, NONSENSE })) {
  const nearest = (await embed(questions, 'query')).map((q) =>
    Math.min(...passages.map((p) => distance(q, p))),
  );
  process.stdout.write(
    `\n${group}: ${Math.min(...nearest).toFixed(3)} to ${Math.max(...nearest).toFixed(3)}\n`,
  );
  for (const [i, question] of questions.entries()) {
    const at = nearest[i] ?? 2;
    const kept = at <= KNOWLEDGE_FARTHEST_MATCH ? 'kept' : 'left out';
    process.stdout.write(`  ${at.toFixed(3)}  ${kept.padEnd(8)}  ${question}\n`);
  }
}
