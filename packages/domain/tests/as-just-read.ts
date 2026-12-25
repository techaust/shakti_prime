import { newId, TranscriptAsRead } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

// For tests about something else than what a page showed: the press of a page read just before it,
// for the Playbook's commands and a recording's words (`asShownNow()` for the schedule's).

type Row = Record<string, unknown>;

/** A rule that is not there: what a page still shows of it, so that the command itself refuses. */
const GONE: Row = { type: 'policy', audience: 'staff', title: '', text: '', state: 'draft' };

async function ruleNow(id: string | undefined): Promise<Row> {
  const [row] = await asMigrator(
    (m) => m<Row[]>`select type, audience, title, text, state from playbook_directives
                     where id = ${id ?? newId()}`,
  );
  return row === undefined ? GONE : { ...row };
}

async function pairNow(checkId: string | undefined): Promise<Row> {
  const [pair] = await asMigrator(
    (m) => m<{ directive: string; other: string }[]>`
      select directive_id::text as directive, other_id::text as other
        from playbook_conflict_checks where id = ${checkId ?? newId()}`,
  );
  const { state: _state, ...draft } = await ruleNow(pair?.directive);
  const other = await ruleNow(pair?.other);
  return {
    ...draft,
    otherType: other.type,
    otherAudience: other.audience,
    otherTitle: other.title,
    otherText: other.text,
    otherState: other.state,
  };
}

/** The input with `seen` as the record stands now, where the command asks for it and none is given. */
export async function asJustRead(command: string, input: unknown): Promise<unknown> {
  const given = input as {
    seen?: unknown;
    directiveId?: string;
    checkId?: string;
    knowledgeFileId?: string;
  };
  if (given.seen !== undefined) return input;
  switch (command) {
    case 'knowledge.playbook.approve':
    case 'knowledge.playbook.edit': {
      const { state: _state, ...words } = await ruleNow(given.directiveId);
      return { ...given, seen: words };
    }
    case 'knowledge.playbook.retire':
      return { ...given, seen: await ruleNow(given.directiveId) };
    case 'knowledge.playbook.resolve_conflict':
      return { ...given, seen: await pairNow(given.checkId) };
    case 'knowledge.transcript.correct': {
      const [row] = await asMigrator(
        (m) => m<{ at: Date | null }[]>`select transcript_corrected_at as at from knowledge_files
                                         where id = ${given.knowledgeFileId ?? newId()}`,
      );
      const at = row?.at ?? null;
      return {
        ...given,
        seen: TranscriptAsRead.parse({
          transcriptCorrectedAt: at === null ? null : new Date(at).toISOString(),
        }),
      };
    }
    default:
      return input;
  }
}
