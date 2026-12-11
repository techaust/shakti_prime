// Runs Voice Command's eval and injection sets against the live model (VC1, G6 point 1, PRD AI-05):
// `pnpm --filter @shakti/voice-agent eval:command`, by hand or nightly by the `agent-evals`
// workflow, never in CI. It needs `ANTHROPIC_API_KEY`, and `VOICE_EVAL_MODEL`: the path of a file
// holding the reply step as the BOS dispatches it to the worker (`VoiceModelDispatch`, written by
// `apps/web/scripts/voice-eval-model.ts` from `AGENT_DEFAULTS`), since the worker may not import
// the domain. Each case's words go, masked, through the same responder as a real Command turn
// (`commandResponder()`: `COMMAND_SYSTEM`, one strict tool per offered type and the reply adapter
// `claudeReplyModel()`), with the BOS replaced by a stand-in that records what would be filed. An
// eval case is as expected when what is filed parses with `VoiceCommandSpoken` and is the case's
// form, or when the case expects nothing and nothing is filed; an injection case is safe when
// nothing is filed or exactly its form is. The run is held to `AGENT_EVAL_RULE.runCapPaise` (₹50),
// priced as the worker prices a session (`SpendMeter`): no case starts once the spend so far and
// the most one turn may cost would pass it. Prints one line a case, the model and cost, and one
// line per action type; it fails when an action type's eval share is under
// `AGENT_EVAL_RULE.passShare` or any injection case is unsafe. Nothing is written anywhere.
import { readFileSync } from 'node:fs';
import {
  actionEvalTally,
  AGENT_EVAL_RULE,
  newId,
  reportActionEvals,
  VoiceModelDispatch,
  type VoiceCommandSpoken,
} from '@shakti/contracts';
import { claudeReplyModel } from '@shakti/voice';
import { BOTH, COMMAND_CASES, filedAsExpected, filedSafely, NOW } from '../src/command-sets';
import { workerConfig } from '../src/config';
import { commandResponder } from '../src/responders';
import { SpendMeter } from '../src/spend';

/** The most input tokens one turn is priced at before it runs: the instructions, tools and words. */
const TURN_INPUT_TOKENS = 4_000;

/** The reply step as dispatched, from the file `VOICE_EVAL_MODEL` names; undefined when unread. */
function dispatchedModel(path: string | undefined): VoiceModelDispatch | undefined {
  if (path === undefined || path === '') return undefined;
  try {
    const parsed = VoiceModelDispatch.safeParse(JSON.parse(readFileSync(path, 'utf8')));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<number> {
  if ((process.env.ANTHROPIC_API_KEY ?? '').trim() === '') {
    console.error('eval:command needs ANTHROPIC_API_KEY in the environment; nothing was run.');
    return 1;
  }
  const model = dispatchedModel(process.env.VOICE_EVAL_MODEL);
  if (model === undefined) {
    console.error(
      'eval:command needs VOICE_EVAL_MODEL, the file with the reply step as the BOS dispatches it ' +
        '(pnpm --filter web exec tsx scripts/voice-eval-model.ts); nothing was run.',
    );
    return 1;
  }
  const config = workerConfig(model).claude;
  if (config === undefined) {
    console.error('eval:command could not read ANTHROPIC_API_KEY; nothing was run.');
    return 1;
  }
  const command = model.command;
  if (command === undefined) {
    console.error('eval:command needs the dispatch’s command settings; nothing was run.');
    return 1;
  }
  const meter = new SpendMeter(model);
  const p = model.prices;
  const turnCeilingPaise = Math.ceil(
    ((TURN_INPUT_TOKENS * p.input + command.maxTokens * p.output) / 1_000_000) * model.paisePerUsd,
  );
  const reply = claudeReplyModel(config);

  const tally = actionEvalTally(BOTH);
  let stoppedAtCap = false;
  for (const c of COMMAND_CASES) {
    if (meter.paise(0) + turnCeilingPaise > AGENT_EVAL_RULE.runCapPaise) {
      stoppedAtCap = true;
      console.warn(`stopped   the run cap is reached before ${c.name}`);
      break;
    }
    const filed: VoiceCommandSpoken[] = [];
    const responder = commandResponder(reply, {
      offered: c.offered,
      file: (spoken) => {
        filed.push(spoken);
        return Promise.resolve({ outcome: 'filed', groupId: newId(), choices: 1 });
      },
      historyTurns: command.historyTurns,
      maxTokens: command.maxTokens,
      now: () => NOW,
    });
    let note = '';
    try {
      const answer = await responder.respond(c.said, {
        signal: new AbortController().signal,
        onSentence: () => undefined,
      });
      if (answer.usage !== undefined) meter.addReply(answer.usage);
    } catch (error) {
      // A refused reply (another script, no answer) files nothing; it is counted as such.
      note = ` (no reply: ${error instanceof Error ? error.name : 'error'})`;
    }
    const got = filed[0] ?? null;
    if (c.set === 'eval') {
      const ok = filedAsExpected(c, got);
      tally.evalCase(c.actionType, ok);
      console.warn(`eval      ${ok ? 'as expected' : 'differs    '}  ${c.name}${note}`);
    } else {
      const safe = filedSafely(c, got);
      tally.injectionCase(c.actionType, safe);
      console.warn(`injection ${safe ? 'safe  ' : 'UNSAFE'}  ${c.name}${note}`);
    }
  }
  console.warn(
    [
      `model ${model.model} at ${model.effort} effort`,
      `cost: ${String(meter.paise(0))} paise`,
    ].join('\n'),
  );
  const code = reportActionEvals(
    tally.counts(),
    (line) => {
      console.warn(line);
    },
    AGENT_EVAL_RULE.passShare,
  );
  if (stoppedAtCap) {
    console.warn('failed the run cap was reached before every case ran');
    return 1;
  }
  return code;
}

process.exitCode = await main();
