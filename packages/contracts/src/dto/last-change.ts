import { z } from 'zod';

/** When a record was last changed, and by whom: no name for the system's own work. */
export const LastChangeDto = z
  .object({ at: z.iso.datetime(), byName: z.string().nullable() })
  .strict();
export type LastChangeDto = z.infer<typeof LastChangeDto>;
