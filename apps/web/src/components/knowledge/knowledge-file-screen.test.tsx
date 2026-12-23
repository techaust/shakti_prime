import type { KnowledgeFileDetailDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { KnowledgeFileScreen } from './knowledge-file-screen';

vi.mock('../../actions/knowledge', () => ({
  correctKnowledgeTranscript: vi.fn(),
  openKnowledgeFile: vi.fn(),
  playKnowledgeRecording: vi.fn(),
  recheckKnowledgeFile: vi.fn(),
}));

function render(
  file: Partial<KnowledgeFileDetailDto>,
  canCorrect = false,
  audioArchived = false,
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <KnowledgeFileScreen
        initial={{
          id: '01990000-0000-7000-8000-00000000f001',
          entityId: 1,
          fileId: '01990000-0000-7000-8000-00000000f002',
          title: 'Pump care guide',
          sensitivity: 'staff_ai_ok',
          sourceType: 'pdf',
          state: 'indexed',
          chunks: 3,
          indexedAt: '2026-11-30T06:30:00.000Z',
          errorReason: null,
          createdAt: '2026-11-30T06:30:00.000Z',
          updatedAt: '2026-11-30T06:30:00.000Z',
          transcript: null,
          transcriptCorrectedAt: null,
          ...file,
        }}
        company="Shakti Supreme"
        entityId={1}
        canCorrect={canCorrect}
        audioArchived={audioArchived}
      />
    </NextIntlClientProvider>,
  );
}

const { open, download } = en.knowledge.file;

describe('a vault file’s page', () => {
  it.each(['pdf', 'photo'] as const)('opens a %s in the browser', (sourceType) => {
    const html = render({ sourceType });
    expect(html).toContain(open);
    expect(html).not.toContain(download);
  });

  it.each(['word', 'excel'] as const)('downloads a file of kind %s', (sourceType) => {
    const html = render({ sourceType });
    expect(html).toContain(download);
    expect(html).not.toContain(open);
  });

  it('offers nothing the server would refuse', () => {
    for (const html of [
      render({ state: 'archived' }),
      render({ state: 'failed', errorReason: 'knowledge_file_rejected' }, true),
      render({ sourceType: 'audio' }),
    ]) {
      expect(html).not.toContain(open);
      expect(html).not.toContain(download);
    }
    expect(render({ state: 'archived' }, true)).toContain(open);
  });

  it('shows an archived recording’s player and transcript only to whoever may add files', () => {
    const recording = {
      sourceType: 'audio',
      state: 'archived',
      transcript: 'Pump ki service har chhe mahine.',
    } as const;
    expect(render(recording)).not.toContain('Pump ki service');
    expect(render(recording, true)).toContain('Pump ki service');
  });

  it('says a recording is archived where its company is out of reach, not that storage failed', () => {
    const recording = { sourceType: 'audio', state: 'archived', entityId: null } as const;
    const html = render(recording, true, true);
    expect(html).toContain(en.errors.knowledge_file_archived);
    expect(html).not.toContain(en.knowledge.file.cannotPlay);
    expect(render(recording, true)).toContain(en.knowledge.file.cannotPlay);
  });
});
