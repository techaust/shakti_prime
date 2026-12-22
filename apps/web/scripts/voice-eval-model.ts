// Prints the voice reply step as the BOS dispatches it to the voice worker (`voiceDispatchModel()`,
// from `AGENT_DEFAULTS`), as JSON, for Voice Command's live eval (G6 point 1): the worker's script
// may import only the contracts, so the `agent-evals` workflow writes this to a file and hands its
// path over as `VOICE_EVAL_MODEL`. Reads no secret and reaches nothing.
// Usage: pnpm --silent --filter web exec tsx scripts/voice-eval-model.ts > voice-model.json
import { voiceDispatchModel } from '../src/integrations/voice/voice-model';

process.stdout.write(`${JSON.stringify(voiceDispatchModel())}\n`);
