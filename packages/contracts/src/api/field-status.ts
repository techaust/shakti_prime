import { z } from 'zod';

/**
 * G4 (docs/runs/phase4/g4-phase4-exit.md point 3): what waits on a phone, sent by the field app with
 * every pull as one header, so the office sees an upload the phone has not even begun
 * (`field.uploads_pending`) and Admin › Team members › Phones shows what waits on each phone. The
 * header carries counts and an age only: `photos=3; oldest=1560; commands=12`, the photos not yet
 * with the office, the oldest one's age in minutes (absent with none), and the commands not yet
 * sent. A header the office cannot read is ignored, never refused.
 */
export const FIELD_STATUS_HEADER = 'x-field-status';

/** The most a phone may report of each: far past a working week offline, so a typo is refused. */
export const FIELD_STATUS_MAX_WAITING = 100_000;
/** A year in minutes. */
export const FIELD_STATUS_MAX_AGE_MINUTES = 525_600;

export const FieldStatus = z
  .object({
    photos: z.number().int().min(0).max(FIELD_STATUS_MAX_WAITING),
    oldestPhotoMinutes: z.number().int().min(0).max(FIELD_STATUS_MAX_AGE_MINUTES).nullable(),
    commands: z.number().int().min(0).max(FIELD_STATUS_MAX_WAITING),
  })
  .strict()
  .refine((s) => s.photos > 0 || s.oldestPhotoMinutes === null, {
    message: 'an oldest photo needs photos waiting',
  });
export type FieldStatus = z.infer<typeof FieldStatus>;

/** The header's value for a phone's status. */
export function formatFieldStatus(status: FieldStatus): string {
  const parts = [`photos=${String(status.photos)}`];
  if (status.oldestPhotoMinutes !== null && status.photos > 0) {
    parts.push(`oldest=${String(status.oldestPhotoMinutes)}`);
  }
  parts.push(`commands=${String(status.commands)}`);
  return parts.join('; ');
}

const PART = /^(photos|oldest|commands)=(\d{1,7})$/;

/** The status a header carries, or undefined when it is absent or not in the header's form. */
export function parseFieldStatus(value: string | null | undefined): FieldStatus | undefined {
  if (value === null || value === undefined || value.length > 120) return undefined;
  const seen = new Map<string, number>();
  for (const raw of value.split(';')) {
    const match = PART.exec(raw.trim());
    if (match === null) return undefined;
    const [, key = '', digits = ''] = match;
    if (seen.has(key)) return undefined;
    seen.set(key, Number(digits));
  }
  const parsed = FieldStatus.safeParse({
    photos: seen.get('photos'),
    oldestPhotoMinutes: seen.get('oldest') ?? null,
    commands: seen.get('commands'),
  });
  return parsed.success ? parsed.data : undefined;
}
