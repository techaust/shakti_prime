import { z } from 'zod';
import { MoneySchema } from './catalogue/enums';

const Count = z.number().int().min(0);

/**
 * What talking to Shakti cost, in rupees, as the voice sessions recorded it (`voice_sessions`): the
 * speech by the minute and the model's words in Teach and Command, today and this month so far (in
 * India), with the talks started. An Ask answer's model spend is in Ask's own runs, so it is
 * counted there and never twice. Read by whoever reads the assistants' spend.
 */
export const VoiceSpend = z
  .object({
    today: MoneySchema,
    monthToDate: MoneySchema,
    talksToday: Count,
    talksMonthToDate: Count,
  })
  .strict();
export type VoiceSpend = z.infer<typeof VoiceSpend>;
