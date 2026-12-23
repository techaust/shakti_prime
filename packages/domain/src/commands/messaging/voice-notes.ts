import {
  DeleteVoiceNoteDto,
  DeleteVoiceNoteInput,
  DomainError,
  NoteWhatsAppVideoDto,
  NoteWhatsAppVideoInput,
  PlayVoiceNoteInput,
  VoiceNoteToPlayDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

// What a customer says or films cannot be masked (docs/07-security.md §5): a voice note is kept
// under the rules of a call recording, and a video is not kept while
// `WORKSHOP_DEFAULTS.whatsapp.keepVideos` is off.

/**
 * `messaging.voice_note.play`, under `calls.recording.listen`, for people only: where a voice note
 * of a chat is stored, for the server to sign a 15-minute address to it, answered as a call's
 * recording is (`calls.recording.play`): only to a person who reads the chat and whose listen scope
 * covers its customer's lead (`app.whatsapp_listen_scope_ok()`), while the note is kept and its
 * checks passed; anything else is not found (`recording_missing`). A command, not a query, so
 * every listen leaves its audit row; `openFile` never opens a voice note.
 */
export const playVoiceNote = defineCommand({
  name: 'messaging.voice_note.play',
  permission: 'calls.recording.listen',
  minScope: 'team',
  peopleOnly: true,
  input: PlayVoiceNoteInput,
  output: VoiceNoteToPlayDto,
  auditFields: ['listenedAt'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(sql`
      select f.id as file_id, f.bucket, f.key, f.name, f.content_type
        from whatsapp_messages m
        join whatsapp_threads t on t.id = m.thread_id and t.entity_id = m.entity_id
        join files f on f.id = m.file_id and f.entity_id = m.entity_id
       where m.id = ${input.messageId}::uuid and m.entity_id = ${input.entityId}
         and app.whatsapp_listen_scope_ok(t.entity_id, t.account_id, t.opportunity_id)
         and f.purpose = 'whatsapp_media' and f.content_type like 'audio/%'
         and f.status = 'ready' and f.deleted_at is null`)) as unknown as {
      file_id: string;
      bucket: string;
      key: string;
      name: string;
      content_type: string;
    }[];
    if (row === undefined) {
      throw new DomainError('not_found', `no voice note to play for ${input.messageId}`, {
        reason: 'recording_missing',
      });
    }
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.file_id,
      entityId: input.entityId,
      after: { listenedAt: ctx.now.toISOString() },
    });
    return VoiceNoteToPlayDto.parse({
      messageId: input.messageId,
      fileId: row.file_id,
      bucket: row.bucket,
      key: row.key,
      name: row.name,
      contentType: row.content_type,
    });
  },
});

/**
 * `messaging.voice_note.delete`: a voice note whose bytes the hourly sweep deleted from the store
 * (past `WORKSHOP_DEFAULTS.retention.callRecordingMonths`, or its customer removed), as
 * `calls.recording.delete` does a recording, by the platform alone (`calls.process`): the file's row
 * is marked deleted and its message keeps what it was (`app.drop_voice_note()`). One already
 * removed, any other file or another company's changes nothing.
 */
export const deleteVoiceNote = defineCommand({
  name: 'messaging.voice_note.delete',
  permission: 'calls.process',
  minScope: 'entity',
  input: DeleteVoiceNoteInput,
  output: DeleteVoiceNoteDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(sql`
      select app.drop_voice_note(${input.entityId}::smallint, ${input.fileId}::uuid) as deleted`)) as unknown as {
      deleted: boolean;
    }[];
    const deleted = row?.deleted === true;
    if (deleted) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: input.fileId,
        entityId: input.entityId,
        after: { deletedAt: ctx.now.toISOString() },
      });
    }
    return { fileId: input.fileId, deleted };
  },
});

/**
 * `messaging.media.note_video`: the platform (`messaging.process`) writes on a customer's message
 * that a video came and was not kept (`app.whatsapp_note_video()`), once, so the chat can say so.
 * Nothing was stored, so nothing is audited, as for the message itself.
 */
export const noteWhatsAppVideo = defineCommand({
  name: 'messaging.media.note_video',
  permission: 'messaging.process',
  minScope: 'entity',
  input: NoteWhatsAppVideoInput,
  output: NoteWhatsAppVideoDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(
      sql`select app.whatsapp_note_video(${input.messageId}::uuid) as noted`,
    )) as unknown as { noted: boolean }[];
    return { messageId: input.messageId, noted: row?.noted === true };
  },
});
