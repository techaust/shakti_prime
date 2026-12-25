import { TranscriptAsRead, PlaybookWordsAsRead } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

// For tests about something else than what a page showed: the press of a page read just before it.

const NO_WORDS: PlaybookWordsAsRead = { type: 'policy', audience: 'staff', title: '', text: '' };

/** The input with `seen` as the record stands now, where the command asks for it and none is given. */
export async function asJustRead(command: string, input: unknown): Promise<unknown> {
  const given = input as { seen?: unknown; directiveId?: string; knowledgeFileId?: string };
  if (given.seen !== undefined) return input;
  if (command === 'knowledge.playbook.approve' || command === 'knowledge.playbook.edit') {
    const [row] = await asMigrator(
      (m) => m`select type, audience, title, text from playbook_directives
                where id = ${given.directiveId ?? null}`,
    );
    return { ...given, seen: row === undefined ? NO_WORDS : PlaybookWordsAsRead.parse(row) };
  }
  if (command === 'knowledge.transcript.correct') {
    const [row] = await asMigrator(
      (m) => m`select transcript_corrected_at as at from knowledge_files
                where id = ${given.knowledgeFileId ?? null}`,
    );
    const at = (row?.at ?? null) as Date | null;
    return {
      ...given,
      seen: TranscriptAsRead.parse({
        transcriptCorrectedAt: at === null ? null : new Date(at).toISOString(),
      }),
    };
  }
  return input;
}
