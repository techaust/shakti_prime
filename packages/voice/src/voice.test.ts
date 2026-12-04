import { describe, expect, it } from 'vitest';
import { bodyOf, stubFetch, urlOf } from './test-fetch';
import {
  claudeConfig as claudeConfigFor,
  claudeReplyModel,
  completeSentences,
  readSse,
  type VoiceModelSettings,
} from './claude-stream';
import { percentile, runTurn, summarize } from './latency';
import type { ReplyModel, SpeechToText, TextToSpeech } from './ports';
import { sarvamConfig, sarvamSpeech } from './sarvam';

/** The voice settings as the web app passes them (`AGENT_DEFAULTS.voice`). */
const SETTINGS: VoiceModelSettings = {
  model: 'claude-sonnet-5-5',
  effort: 'low',
  thinking: 'between_tools',
  maxTokens: 400,
};
const PRICED = new Set(['claude-sonnet-5-5', 'claude-haiku-5-5']);
const claudeConfig = (env: Readonly<Record<string, string | undefined>>) =>
  claudeConfigFor(SETTINGS, (model) => PRICED.has(model), env);

function stream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

/** A Messages API stream as the API sends it, split mid-event to test the buffering. */
const CLAUDE_STREAM = [
  'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","role":"assistant","usage":{"input_tokens":42,"output_tokens":1}}}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Ji, 5 HP pump "}}\n\nevent: content_block_del',
  'ta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"stock mein hai. Kal"}}\n\n',
  'event: ping\ndata: {"type":"ping"}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" dispatch ho jayega."}}\n\n',
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":18}}\n\n',
  'event: message_stop\ndata: {"type":"message_stop"}\n\n',
];

describe('latency statistics', () => {
  it('uses nearest-rank percentiles', () => {
    const values = [900, 1200, 1100, 1000, 3000, 1300, 1250, 1150, 1050, 950];
    expect(percentile(values, 50)).toBe(1100);
    expect(percentile(values, 95)).toBe(3000);
    expect(summarize(values)).toEqual({ n: 10, p50: 1100, p95: 3000, min: 900, max: 3000 });
    expect(Number.isNaN(percentile([], 50))).toBe(true);
  });
});

describe('the Claude stream', () => {
  it('splits server-sent events across chunk boundaries', async () => {
    const events = [];
    for await (const e of readSse(stream(CLAUDE_STREAM))) events.push(e.event);
    expect(events).toEqual([
      'message_start',
      'content_block_start',
      'content_block_delta',
      'content_block_delta',
      'ping',
      'content_block_delta',
      'content_block_stop',
      'message_delta',
      'message_stop',
    ]);
  });

  it('times the first text and the first sentence, and sends the documented request', async () => {
    const fetchImpl = stubFetch(() => new Response(stream(CLAUDE_STREAM), { status: 200 }));
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const model = claudeReplyModel(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    const reply = await model.reply('Speak briefly.', 'pump ka stock hai?');
    expect(reply.text).toBe('Ji, 5 HP pump stock mein hai. Kal dispatch ho jayega.');
    expect(reply.firstSentence).toBe('Ji, 5 HP pump stock mein hai.');
    expect(reply.firstTokenMs).toBeLessThanOrEqual(reply.firstSentenceMs);
    expect(reply.firstSentenceMs).toBeLessThanOrEqual(reply.totalMs);

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(urlOf(url)).toBe('https://api.anthropic.com/v1/messages');
    const headers = new Headers(init?.headers);
    expect(headers.get('x-api-key')).toBe('anthropic-test-key');
    expect(headers.get('anthropic-version')).toBe('2023-06-01');
    expect(JSON.parse(bodyOf(init))).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: 400,
      stream: true,
      system: 'Speak briefly.',
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'pump ka stock hai?' }],
    });
    expect(reply.usage).toEqual({
      inputTokens: 42,
      outputTokens: 18,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
  });

  it("takes the caller's model settings, and only a priced model to compare", () => {
    const key = { ANTHROPIC_API_KEY: 'anthropic-test-key' };
    expect(claudeConfig(key)).toMatchObject({ ...SETTINGS, baseUrl: 'https://api.anthropic.com' });
    expect(claudeConfig({ ...key, VOICE_SPIKE_MODEL: '  ' })?.model).toBe('claude-sonnet-5-5');
    const haiku = claudeConfig({ ...key, VOICE_SPIKE_MODEL: 'claude-haiku-5-5' });
    expect(haiku).toMatchObject({ model: 'claude-haiku-5-5', thinking: undefined });
    expect(() => claudeConfig({ ...key, VOICE_SPIKE_MODEL: 'claude-sonnet-5' })).toThrow(
      /does not list/,
    );
    expect(claudeConfig({})).toBeUndefined();
  });

  it('hands each sentence over as it ends, with the earlier turns before the new text', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const fetchImpl = stubFetch(
      () =>
        new Response(stream(CLAUDE_STREAM), { headers: { 'content-type': 'text/event-stream' } }),
    );
    const sentences: string[] = [];
    const model = claudeReplyModel(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    await model.reply('system', 'pump?', {
      history: [
        { role: 'user', text: 'namaste' },
        { role: 'assistant', text: 'Ji, boliye.' },
      ],
      onSentence: (sentence) => sentences.push(sentence),
    });
    expect(sentences).toEqual(['Ji, 5 HP pump stock mein hai.', 'Kal dispatch ho jayega.']);
    const sent = JSON.parse(bodyOf(fetchImpl.mock.calls[0]?.[1])) as { messages: unknown[] };
    expect(sent.messages).toEqual([
      { role: 'user', content: 'namaste' },
      { role: 'assistant', content: 'Ji, boliye.' },
      { role: 'user', content: 'pump?' },
    ]);
    expect(completeSentences('Ji. Haan? Ab', 0)).toEqual({ sentences: ['Ji.', 'Haan?'], end: 9 });
  });

  it('stops when the caller stops it', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const stop = new AbortController();
    stop.abort();
    const model = claudeReplyModel(config, {
      fetch: (_url, init) =>
        init?.signal?.aborted === true
          ? Promise.reject(new DOMException('stopped', 'AbortError'))
          : Promise.resolve(new Response(stream(CLAUDE_STREAM))),
      timeoutMs: 1_000,
    });
    await expect(model.reply('s', 'u', { signal: stop.signal })).rejects.toMatchObject({
      provider: 'anthropic',
      failure: 'timeout',
    });
  });

  it('refuses a declined reply', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const declined = claudeReplyModel(config, {
      fetch: () =>
        Promise.resolve(
          new Response(
            stream([
              'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Ji. "}}\n\n',
              'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"refusal"}}\n\n',
            ]),
          ),
        ),
      timeoutMs: 1_000,
    });
    await expect(declined.reply('s', 'u')).rejects.toMatchObject({ vendorCode: 'refusal' });
  });

  it('turns an error event or an error status into a provider error', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const overloaded = claudeReplyModel(config, {
      fetch: () =>
        Promise.resolve(
          new Response(
            stream([
              'event: error\ndata: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
            ]),
          ),
        ),
      timeoutMs: 1_000,
    });
    await expect(overloaded.reply('s', 'u')).rejects.toMatchObject({
      vendorCode: 'overloaded_error',
    });
    const refused = claudeReplyModel(config, {
      fetch: () =>
        Promise.resolve(
          Response.json({ error: { type: 'authentication_error' } }, { status: 401 }),
        ),
      timeoutMs: 1_000,
    });
    await expect(refused.reply('s', 'u')).rejects.toMatchObject({ status: 401 });
  });
});

/** A reply that speaks a sentence and then calls a tool, as the Messages API streams it. */
const TOOL_STREAM = [
  'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":120,"output_tokens":1}}}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Ji, callback rakh rahi hoon."}}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"create_task","input":{}}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"lead\\": \\"Ram"}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"esh\\", \\"time\\": \\"10:00\\"}"}}\n\n',
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":1}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":40}}\n\n',
];

describe('the Claude stream with tools (VC1)', () => {
  const TOOL = {
    name: 'create_task',
    description: 'A callback on a lead.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  };

  it('offers strict tools with an automatic choice, and answers the calls with their input', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const fetchImpl = stubFetch(() => new Response(stream(TOOL_STREAM)));
    const model = claudeReplyModel(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    const sentences: string[] = [];
    const started: string[] = [];
    const reply = await model.reply('system', 'kal das baje callback', {
      tools: [TOOL],
      maxTokens: 600,
      onSentence: (sentence) => sentences.push(sentence),
      onToolStart: (name) => started.push(name),
    });
    expect(reply.text).toBe('Ji, callback rakh rahi hoon.');
    expect(sentences).toEqual(['Ji, callback rakh rahi hoon.']);
    expect(started).toEqual(['create_task']);
    expect(reply.toolCalls).toEqual([
      { name: 'create_task', input: { lead: 'Ramesh', time: '10:00' } },
    ]);
    const body = JSON.parse(bodyOf(fetchImpl.mock.calls[0]?.[1])) as Record<string, unknown>;
    expect(body).toMatchObject({
      max_tokens: 600,
      tools: [
        {
          name: 'create_task',
          description: 'A callback on a lead.',
          input_schema: TOOL.inputSchema,
          strict: true,
        },
      ],
      tool_choice: { type: 'auto' },
    });
  });

  it('takes a reply that is a tool call alone, and answers unreadable input as undefined', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const only = [TOOL_STREAM[0] ?? '', ...TOOL_STREAM.slice(3, 5), ...TOOL_STREAM.slice(6)];
    const model = claudeReplyModel(config, {
      fetch: () => Promise.resolve(new Response(stream(only))),
      timeoutMs: 1_000,
    });
    const reply = await model.reply('system', 'u', { tools: [TOOL] });
    expect(reply.text).toBe('');
    expect(reply.toolCalls).toEqual([{ name: 'create_task', input: undefined }]);
    // Without tools the request names none.
    const plain = stubFetch(() => new Response(stream(CLAUDE_STREAM)));
    await claudeReplyModel(config, { fetch: plain, timeoutMs: 1_000 }).reply('s', 'u');
    const body = JSON.parse(bodyOf(plain.mock.calls[0]?.[1])) as Record<string, unknown>;
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });
});

describe('Sarvam', () => {
  const config = sarvamConfig({ SARVAM_API_KEY: 'sarvam-test-key' });
  if (config === undefined) throw new Error('config expected');

  it('sends the recording as a form, asks for Roman script and reads the transcript', async () => {
    const fetchImpl = stubFetch(() =>
      Response.json({
        request_id: 'r1',
        transcript: 'pump ka stock hai',
        language_code: 'hi-IN',
      }),
    );
    const speech = sarvamSpeech(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    const result = await speech.transcribe(new Uint8Array([1, 2, 3]), {
      mimeType: 'audio/wav',
      languageCode: 'hi-IN',
    });
    expect(result).toMatchObject({ text: 'pump ka stock hai', languageCode: 'hi-IN' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(urlOf(url)).toBe('https://api.sarvam.ai/speech-to-text');
    expect(new Headers(init?.headers).get('api-subscription-key')).toBe('sarvam-test-key');
    const form = init?.body as FormData;
    expect(form.get('model')).toBe('saaras:v3');
    expect(form.get('mode')).toBe('translit');
    expect(form.get('language_code')).toBe('hi-IN');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('refuses a transcript in Devanagari, naming no text', async () => {
    // "pump ka stock hai" with its first word in Devanagari, built from code points (ADR 0014).
    const pump = String.fromCodePoint(0x092a, 0x0902, 0x092a);
    const fetchImpl = stubFetch(() =>
      Response.json({ transcript: `${pump} ka stock hai`, language_code: 'hi-IN' }),
    );
    const speech = sarvamSpeech(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    const failed = speech.transcribe(new Uint8Array([1]), {
      mimeType: 'audio/wav',
      languageCode: 'hi-IN',
    });
    await expect(failed).rejects.toMatchObject({
      failure: 'invalid_response',
      vendorCode: 'not_roman_script',
    });
    await expect(failed).rejects.not.toThrow(/stock/);
  });

  it('asks for speech and decodes the audio', async () => {
    const fetchImpl = stubFetch(() =>
      Response.json({ request_id: 'r2', audios: [Buffer.from('RIFF').toString('base64')] }),
    );
    const speech = sarvamSpeech(config, { fetch: fetchImpl, timeoutMs: 1_000 });
    const result = await speech.synthesize('Namaste', { languageCode: 'hi-IN' });
    expect(Buffer.from(result.audio).toString()).toBe('RIFF');
    expect(JSON.parse(bodyOf(fetchImpl.mock.calls[0]?.[1]))).toEqual({
      text: 'Namaste',
      target_language_code: 'hi-IN',
      speaker: 'anushka',
      model: 'bulbul:v2',
    });
  });

  it('reports a refusal and an answer without audio', async () => {
    const refused = sarvamSpeech(config, {
      fetch: () =>
        Promise.resolve(
          Response.json({ error: { code: 'invalid_api_key_error' } }, { status: 403 }),
        ),
      timeoutMs: 1_000,
    });
    await expect(refused.synthesize('x', { languageCode: 'hi-IN' })).rejects.toMatchObject({
      status: 403,
      vendorCode: 'invalid_api_key_error',
    });
    const empty = sarvamSpeech(config, {
      fetch: () => Promise.resolve(Response.json({ audios: [] })),
      timeoutMs: 1_000,
    });
    await expect(empty.synthesize('x', { languageCode: 'hi-IN' })).rejects.toMatchObject({
      failure: 'invalid_response',
    });
  });
});

describe('one spoken turn', () => {
  it('adds the transcript, first sentence and its audio into the first-audio time', async () => {
    const stt: SpeechToText = {
      vendor: 'fake',
      transcribe: () => Promise.resolve({ text: 'stock?', languageCode: 'hi-IN', ms: 300 }),
    };
    const llm: ReplyModel = {
      vendor: 'fake',
      model: 'claude-sonnet-5-5',
      reply: () =>
        Promise.resolve({
          text: 'Ji haan. Kal aayega.',
          firstTokenMs: 250,
          firstSentenceMs: 400,
          toolCalls: [],
          firstSentence: 'Ji haan.',
          totalMs: 700,
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        }),
    };
    const spoken: string[] = [];
    const tts: TextToSpeech = {
      vendor: 'fake',
      synthesize: (text) => {
        spoken.push(text);
        return Promise.resolve({ audio: new Uint8Array(), mimeType: 'audio/wav', ms: 200 });
      },
    };
    const turn = await runTurn(
      new Uint8Array(),
      { mimeType: 'audio/wav', languageCode: 'hi-IN', system: 's' },
      { stt, llm, tts },
    );
    expect(spoken).toEqual(['Ji haan.', 'Kal aayega.']);
    expect(turn.timing).toMatchObject({ firstAudioMs: 900, sequentialMs: 1400 });
  });
});

describe('a reply outside Roman script', () => {
  it('is refused, whether the event carries the script or its escape', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const pump = String.fromCodePoint(0x092a, 0x0902, 0x092a);
    for (const piece of [pump, '\\u092a']) {
      const model = claudeReplyModel(config, {
        fetch: () =>
          Promise.resolve(
            new Response(
              stream([
                `event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Ji, ${piece} stock mein hai."}}\n\n`,
              ]),
            ),
          ),
        timeoutMs: 1_000,
      });
      await expect(model.reply('s', 'u')).rejects.toMatchObject({
        provider: 'anthropic',
        vendorCode: 'not_roman_script',
      });
    }
  });
});

describe('vendor text in errors', () => {
  it('turns a malformed Sarvam frame or Claude event into an error with no cause or text', async () => {
    const config = claudeConfig({ ANTHROPIC_API_KEY: 'anthropic-test-key' });
    if (config === undefined) throw new Error('config expected');
    const model = claudeReplyModel(config, {
      fetch: () =>
        Promise.resolve(
          new Response(stream(['event: content_block_delta\ndata: {"delta": paanch HP\n\n'])),
        ),
      timeoutMs: 1_000,
    });
    const failed = model.reply('s', 'u');
    await expect(failed).rejects.toMatchObject({ failure: 'invalid_response', cause: undefined });
    await expect(failed).rejects.not.toThrow(/paanch/);

    const sarvam = sarvamConfig({ SARVAM_API_KEY: 'sarvam-test-key' });
    if (sarvam === undefined) throw new Error('config expected');
    const batch = sarvamSpeech(sarvam, {
      fetch: () => Promise.resolve(new Response('{"transcript": paanch HP', { status: 200 })),
      timeoutMs: 1_000,
    }).transcribe(new Uint8Array(1), { mimeType: 'audio/wav', languageCode: 'hi-IN' });
    await expect(batch).rejects.toMatchObject({ failure: 'invalid_response', cause: undefined });
    await expect(batch).rejects.not.toThrow(/paanch/);
  });

  it('trims the keys and refuses one holding a control character, without quoting it', () => {
    expect(sarvamConfig({ SARVAM_API_KEY: '  sarvam-test-key\n' })?.apiKey).toBe('sarvam-test-key');
    expect(sarvamConfig({ SARVAM_API_KEY: '   ' })).toBeUndefined();
    expect(() => sarvamConfig({ SARVAM_API_KEY: 'sarvam\u0007key' })).toThrow(
      'SARVAM_API_KEY holds a control character',
    );
    expect(() => claudeConfig({ ANTHROPIC_API_KEY: 'anthropic\u0000key' })).toThrow(
      /^ANTHROPIC_API_KEY holds a control character$/,
    );
  });
});
