/**
 * The three steps of a spoken turn (BLUEPRINT §9.2): speech to text, a reply from the model, text
 * to speech. The voice worker (Phase 2, LiveKit Agents) streams all three; the spike and the
 * benchmark (docs/03-roadmap-appendix/phase2.md §5.3) time each behind these interfaces so vendors
 * can be swapped without touching the measurement.
 *
 * Every transcript an adapter answers is in Roman script: an adapter refuses a transcript in
 * Devanagari rather than pass it on (ADR 0014, `roman-script.ts`). An adapter may turn a Hinglish
 * line into Devanagari inside itself for the vendor's pronunciation; that text is never answered,
 * shown, stored or logged.
 *
 * Whole recordings (call recordings for A2, vault audio for K3) go through `transcribeRecording()`
 * in `recording.ts`, which cuts them into pieces the batch `SpeechToText` accepts.
 */

/** Milliseconds from a fixed start. Live runs use `performance.now()`; replays drive their own. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => performance.now() };

export interface Transcript {
  text: string;
  languageCode: string | undefined;
  ms: number;
}

/** Batch speech to text: one short recording (the vendor's limit, about 30 seconds) per call. */
export interface SpeechToText {
  readonly vendor: string;
  transcribe(
    audio: Uint8Array,
    options: { mimeType: string; languageCode: string },
  ): Promise<Transcript>;
}

export interface Speech {
  audio: Uint8Array;
  mimeType: string;
  ms: number;
}

export interface TextToSpeech {
  readonly vendor: string;
  synthesize(text: string, options: { languageCode: string; speaker?: string }): Promise<Speech>;
}

/** What a streaming recogniser reports, each at the clock time it arrived. */
export type SttEvent =
  | { type: 'speech_start'; atMs: number }
  /** The recogniser decided the speaker stopped (its voice activity detection). */
  | { type: 'speech_end'; atMs: number }
  /** A transcript that may still change; not every vendor or endpoint sends them. */
  | { type: 'partial'; text: string; atMs: number }
  /** A settled transcript of what was said since the last one. */
  | { type: 'final'; text: string; languageCode: string | undefined; atMs: number };

export interface SttStream {
  /** Audio as it is captured: 16-bit little-endian PCM, mono, at the opened sample rate. */
  send(audio: Uint8Array): void;
  /** No more audio: the vendor settles what it heard, then `events` ends. */
  end(): void;
  /** Stops at once, without waiting for the vendor. */
  close(): void;
  /** Read once; ends after `end()` is answered or the vendor closes, throws on a vendor error. */
  readonly events: AsyncIterable<SttEvent>;
}

export interface StreamingSpeechToText {
  readonly vendor: string;
  open(options: { languageCode: string; sampleRate: number }): Promise<SttStream>;
}

export interface SpeechChunk {
  audio: Uint8Array;
  mimeType: string;
  /** Clock time the chunk arrived; the first chunk's time, less the `speak()` call's, times the step. */
  atMs: number;
}

export interface TtsStream {
  /** Speaks one piece of text (a sentence), yielding its audio as it comes, then ends. */
  speak(text: string): AsyncIterable<SpeechChunk>;
  close(): void;
}

/** Opened before the reply is ready, so a sentence's first audio does not wait for a connection. */
export interface StreamingTextToSpeech {
  readonly vendor: string;
  open(options: { languageCode: string; speaker?: string }): Promise<TtsStream>;
}

/** Tokens a reply used, as the Messages API reports them, for its cost. */
export interface ReplyUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/**
 * A tool the model may call (Voice Command mode, VC1): a strict JSON schema the API holds the
 * call's input to. The caller checks the input again against its own contract before acting on it.
 */
export interface ReplyTool {
  name: string;
  description: string;
  /** The input's JSON schema: an object with `additionalProperties: false`. */
  inputSchema: Readonly<Record<string, unknown>>;
}

/** A tool call the model made, with its input parsed from JSON (unchecked: the caller checks it). */
export interface ReplyToolCall {
  name: string;
  input: unknown;
}

export interface Reply {
  text: string;
  /** The tool calls the model made, in order; empty when it made none or was given no tools. */
  toolCalls: ReplyToolCall[];
  /** From the request to the first streamed text. */
  firstTokenMs: number;
  /** From the request to the end of the first sentence: what the voice can start speaking. */
  firstSentenceMs: number;
  firstSentence: string;
  totalMs: number;
  usage: ReplyUsage;
}

/** An earlier turn of the conversation, for a reply that follows on (a Teach interview). */
export interface ReplyTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ReplyOptions {
  /** The conversation so far, oldest first; the new text follows it. */
  history?: readonly ReplyTurn[];
  /** Each sentence as it ends, so its speech can start before the reply is done. */
  onSentence?: (sentence: string) => void;
  /** Stops the reply (the person spoke over it); the call then throws. */
  signal?: AbortSignal;
  /**
   * Tools the model may call, offered with `tool_choice` `auto` (Sonnet 5.5 refuses a forced
   * choice); none when left out.
   */
  tools?: readonly ReplyTool[];
  /** Called once when the model begins its first tool call, before its input has arrived. */
  onToolStart?: (name: string) => void;
  /** The answer's length for this reply, in place of the configured one. */
  maxTokens?: number;
}

export interface ReplyModel {
  readonly vendor: string;
  /** The model's id, for its price. */
  readonly model: string;
  reply(system: string, userText: string, options?: ReplyOptions): Promise<Reply>;
}
