import { z } from 'zod';
import { WHATSAPP_SOUND_TYPES } from '../../api/files';
import { EntityIdSchema, IdSchema } from '../../ids';

// A customer's voice note, whose listens are audited and which is removed when a call recording
// would be, and a video, not kept while `WORKSHOP_DEFAULTS.whatsapp.keepVideos` is off
// (docs/07-security.md §8): neither can be masked.

/** `messaging.media.note_video`: the platform writes that a video came and was not kept. */
export const NoteWhatsAppVideoInput = z
  .object({ entityId: EntityIdSchema, messageId: IdSchema })
  .strict();
export type NoteWhatsAppVideoInput = z.input<typeof NoteWhatsAppVideoInput>;

export const NoteWhatsAppVideoDto = z.object({ messageId: IdSchema, noted: z.boolean() }).strict();
export type NoteWhatsAppVideoDto = z.infer<typeof NoteWhatsAppVideoDto>;

/** `messaging.voice_note.play`: the voice note a message of a chat brought, to hear. */
export const PlayVoiceNoteInput = z
  .object({ entityId: EntityIdSchema, messageId: IdSchema })
  .strict();
export type PlayVoiceNoteInput = z.input<typeof PlayVoiceNoteInput>;

/**
 * Where the voice note to play is stored, answered to the server, which signs a short-lived
 * address for it; never sent to a screen.
 */
export const VoiceNoteToPlayDto = z
  .object({
    messageId: IdSchema,
    fileId: IdSchema,
    bucket: z.string(),
    key: z.string(),
    name: z.string(),
    contentType: z.enum(WHATSAPP_SOUND_TYPES),
  })
  .strict();
export type VoiceNoteToPlayDto = z.infer<typeof VoiceNoteToPlayDto>;

/** `messaging.voice_note.delete`: a voice note whose bytes the hourly sweep removed. */
export const DeleteVoiceNoteInput = z
  .object({ entityId: EntityIdSchema, fileId: IdSchema })
  .strict();
export type DeleteVoiceNoteInput = z.input<typeof DeleteVoiceNoteInput>;

export const DeleteVoiceNoteDto = z.object({ fileId: IdSchema, deleted: z.boolean() }).strict();
export type DeleteVoiceNoteDto = z.infer<typeof DeleteVoiceNoteDto>;
