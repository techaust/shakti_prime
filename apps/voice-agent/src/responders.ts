import {
  newId,
  VOICE_COMMAND_TOOLS,
  voiceCommandFromTool,
  voiceCommandToolSchema,
  VoiceDraft,
  type AskSourceLabelDto,
  type TalkPromptName,
  type VoiceCommandActionType,
  type VoiceCommandProposalDto,
  type VoiceCommandSpoken,
} from '@shakti/contracts';
import { maskForModel } from '@shakti/contracts/masking';
import { completeSentences, type ReplyModel, type ReplyTool, type ReplyTurn } from '@shakti/voice';
import { BosError, type SpokenAnswer } from './bos-client';
import { commandSystem, DRAFT_SYSTEM, said, TEACH_SYSTEM } from './prompts';
import type { Responder } from './session';

/** The most sentences of an Ask answer spoken aloud; the cited cards show the rest of it. */
export const SPOKEN_ANSWER_SENTENCES = 2;

/** An answer's text as it is spoken: without the citation marks the cards stand for. */
export function spokenText(answer: string): string {
  return answer
    .replace(/\[ref:[^\]]*\]/g, '')
    .replace(/\s+([.,?!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Ask (docs/03-roadmap-appendix/phase2.md §7.5): B1's service through `POST /api/v1/ask` as the
 * person, a short spoken answer (its first two sentences) and the cited records on the screen. No
 * model runs in the worker for Ask: B1's runs on the BOS under the person's grants and caps.
 */
export function askResponder(
  ask: (question: string, signal: AbortSignal) => Promise<SpokenAnswer>,
): Responder {
  return {
    async respond(text, turn) {
      const answer = await ask(text, turn.signal);
      const words = spokenText(answer.text);
      const { sentences, end } = completeSentences(`${words} `, 0);
      const spoken = sentences.length > 0 ? sentences : [words.slice(end).trim()];
      for (const sentence of spoken.slice(0, SPOKEN_ANSWER_SENTENCES)) {
        if (sentence !== '') turn.onSentence(sentence);
      }
      const cards: AskSourceLabelDto[] = answer.sources;
      return { cards };
    },
  };
}

/** The most earlier turns a Teach reply reads: the interview, kept short. */
export const TEACH_HISTORY_TURNS = 24;

/** The JSON array a drafting reply answers with, as directives the person may save. */
export function parseDrafts(text: string): VoiceDraft[] {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end < start) return [];
  let items: unknown;
  try {
    items = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, 5)
    .map((item: unknown) =>
      VoiceDraft.safeParse({
        ...(typeof item === 'object' && item !== null ? item : {}),
        id: newId(),
      }),
    )
    .flatMap((parsed) => (parsed.success ? [parsed.data] : []));
}

/**
 * Teach: an interview by the model, one short question at a time, keeping the conversation; on
 * the person's tap, the interview drafted as directives the person saves on the screen through
 * `knowledge.playbook.draft` under their own sign-in (never by the worker). The person's speech is
 * masked before every model call (SECURITY §3.4, `maskForModel()`, as the BOS masks its own): each
 * turn as it is sent and kept, and the drafting transcript again as a whole.
 */
export function teachResponder(model: ReplyModel, drafter: ReplyModel = model): Responder {
  const history: ReplyTurn[] = [];
  return {
    async respond(text, turn) {
      const masked = maskForModel(text);
      const reply = await model.reply(TEACH_SYSTEM, masked, {
        history: history.slice(-TEACH_HISTORY_TURNS),
        onSentence: turn.onSentence,
        signal: turn.signal,
      });
      history.push({ role: 'user', text: masked }, { role: 'assistant', text: reply.text });
      return { usage: reply.usage };
    },
    async makeDrafts(signal) {
      if (history.length === 0) return { drafts: [] };
      const transcript = maskForModel(
        history.map((t) => `${t.role === 'user' ? 'Person' : 'Shakti'}: ${t.text}`).join('\n'),
      );
      const reply = await drafter.reply(DRAFT_SYSTEM, transcript, { signal });
      return { drafts: parseDrafts(reply.text), usage: reply.usage };
    },
  };
}

/** What a Command session's responder needs besides its model. */
export interface CommandDeps {
  /** The action types the session offers (`VoiceDispatchMetadata.commandTypes`). */
  offered: readonly VoiceCommandActionType[];
  /** Files one spoken request through the BOS (`BosClient.command`), with the turn's key. */
  file: (
    spoken: VoiceCommandSpoken,
    idempotencyKey: string,
    signal: AbortSignal,
  ) => Promise<VoiceCommandProposalDto>;
  /** The earlier turns the model reads, and a tool turn's answer length (the dispatch's). */
  historyTurns: number;
  maxTokens: number;
  now: () => Date;
}

/** The fixed line for what a filing came to. */
function lineFor(filed: VoiceCommandProposalDto): TalkPromptName {
  if (filed.outcome === 'not_found') return 'voice_command_not_found';
  if (filed.outcome === 'too_many') return 'voice_command_too_many';
  return filed.choices > 1 ? 'voice_command_choose' : 'voice_command_ready';
}

/**
 * The fixed line for a filing the BOS refused: a reason the person can act on has a line of its
 * own (a type their role does not hold, a time already past); anything else is said as failed.
 */
const REFUSAL_LINES: Readonly<Partial<Record<string, TalkPromptName>>> = {
  voice_command_not_allowed: 'voice_command_not_allowed',
  voice_command_time_past: 'voice_command_time_past',
};

function refusalLine(error: unknown): TalkPromptName {
  const reason = error instanceof BosError ? error.reason : undefined;
  return (reason === undefined ? undefined : REFUSAL_LINES[reason]) ?? 'voice_command_failed';
}

/** The tools of the offered types, each built from its spoken form's contract. */
export function commandTools(offered: readonly VoiceCommandActionType[]): ReplyTool[] {
  return offered.map((type) => ({
    name: VOICE_COMMAND_TOOLS[type].name,
    description: VOICE_COMMAND_TOOLS[type].description,
    inputSchema: voiceCommandToolSchema(type),
  }));
}

/**
 * Command (VC1, docs/03-roadmap-appendix/phase6.md §5): the person's words, masked
 * (`maskForModel()`), go to the model with one strict tool per offered action type and the earlier
 * turns only; nothing of the BOS reaches the model. Its first sentence is spoken as it ends; when it
 * reaches a tool call with nothing said yet, "one moment" is said at once. Only the first tool call
 * is filed, once its input passes the spoken form's contract; the BOS files it as proposals the
 * person confirms on the screen, and one fixed line per outcome is spoken (none names anyone). A
 * filing's group id goes to the page, which reads the proposals itself. Nothing runs from speech.
 */
export function commandResponder(model: ReplyModel, deps: CommandDeps): Responder {
  const history: ReplyTurn[] = [];
  const tools = commandTools(deps.offered);
  return {
    async respond(text, turn) {
      const masked = maskForModel(text);
      let spoke = false;
      const speak = (sentence: string) => {
        spoke = true;
        turn.onSentence(sentence);
      };
      const reply = await model.reply(commandSystem(deps.now()), masked, {
        history: history.slice(-deps.historyTurns),
        onSentence: speak,
        signal: turn.signal,
        tools,
        maxTokens: deps.maxTokens,
        onToolStart: () => {
          if (!spoke) speak(said('voice_command_heard'));
        },
      });
      let line: TalkPromptName | undefined;
      let groupId: string | undefined;
      // One request a turn: only the first call is filed, whatever else the model asked for.
      const [call] = reply.toolCalls;
      if (call !== undefined) {
        const spoken = voiceCommandFromTool(deps.offered, call.name, call.input);
        if (spoken === undefined) {
          line = 'voice_command_failed';
        } else {
          try {
            const filed = await deps.file(spoken, newId(), turn.signal);
            line = lineFor(filed);
            if (filed.outcome === 'filed') groupId = filed.groupId;
          } catch (error) {
            if (turn.signal.aborted) throw error;
            line = refusalLine(error);
          }
        }
        speak(said(line));
      }
      const answered = [reply.text, line === undefined ? '' : said(line)]
        .filter((part) => part !== '')
        .join(' ');
      history.push({ role: 'user', text: masked }, { role: 'assistant', text: answered });
      return { usage: reply.usage, ...(groupId === undefined ? {} : { commandGroupId: groupId }) };
    },
  };
}
