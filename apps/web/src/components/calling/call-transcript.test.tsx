import type { CallTranscriptStateDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CALL_TRANSCRIPT_FAILURE_VALUES } from '../../screens/contract-values';
import { CallTranscript } from './call-transcript';
import { transcriptStateOf } from './call-transcript-state';

vi.mock('../../actions/dialling', () => ({ retryCallTranscript: vi.fn() }));

const copy = en.customers.timeline.transcript;

function render(transcript: CallTranscriptStateDto): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <CallTranscript
        providerCallId="0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a0e"
        transcript={transcript}
      />
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
}

describe('a call whose recording has no transcript', () => {
  it('says why, with Try again only where trying again can change it', () => {
    for (const failure of CALL_TRANSCRIPT_FAILURE_VALUES) {
      const html = render({ state: 'failed', entityId: 1, failure, canRetry: true });
      expect(html).toContain(copy.failed[failure]);
      expect(html).toContain(copy.retry);
    }
    expect(
      render({ state: 'failed', entityId: 1, failure: 'too_long', canRetry: false }),
    ).not.toContain(copy.retry);
  });

  it('says one asked for again is on its way, with nothing to press', () => {
    const html = render({ state: 'requested', entityId: 1 });
    expect(html).toContain(copy.requested);
    expect(html).not.toContain(copy.retry);
  });

  it('takes only what the timeline sends of it', () => {
    const failed = {
      providerCallId: 'c',
      transcriptState: 'failed',
      transcriptCompany: 1,
      transcriptFailure: 'timed_out',
      transcriptCanRetry: true,
    };
    expect(transcriptStateOf(failed)).toEqual({
      state: 'failed',
      entityId: 1,
      failure: 'timed_out',
      canRetry: true,
    });
    expect(transcriptStateOf({ transcriptState: 'requested', transcriptCompany: 1 })).toEqual({
      state: 'requested',
      entityId: 1,
    });
    for (const other of [
      { providerCallId: 'c' },
      { ...failed, transcriptFailure: 'the vendor said no' },
      { ...failed, transcriptCompany: '1' },
      { ...failed, transcriptCanRetry: undefined },
      { ...failed, transcriptState: 'done' },
    ]) {
      expect(transcriptStateOf(other)).toBeUndefined();
    }
  });
});
