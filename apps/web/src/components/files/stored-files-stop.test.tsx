import type { StoredRoundStoppedDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { StoredFilesStop } from './stored-files-stop';

vi.mock('../../actions/files', () => ({ releaseStoredFiles: vi.fn() }));

const words = en.integrations.storedFiles;
const render = (stop: Partial<StoredRoundStoppedDto>): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <StoredFilesStop
        stop={{
          id: '0199b0b0-0000-7000-8000-000000000001',
          cause: 'too_many',
          stoppedAt: '2026-12-25T06:30:00.000Z',
          files: 15,
          recorded: 200,
          ...stop,
        }}
      />
    </NextIntlClientProvider>,
  );

describe('the stop of clearing out stored files', () => {
  it('says how many files it is about and asks for a reason before it goes on', () => {
    const shown = render({});
    expect(shown).toContain('There were more of them than usual');
    expect(shown).toContain('25-12-2026');
    expect(shown).toContain('15 stored files have no record. 200 files have one.');
    expect(shown).toContain(words.reason);
    expect(shown).toContain(words.submit);
  });

  it('says a copy was put back, and has no button while the files are still being counted', () => {
    for (const cause of ['database', 'store_ahead'] as const) {
      const shown = render({ cause, files: null, recorded: null });
      expect(shown).toContain('an older copy that was put back');
      expect(shown).toContain(words.counting);
      expect(shown).not.toContain(words.submit);
    }
  });
});
