'use client';

import { partOfPage } from '../screens/part-of-page';

/** The choice of a chat, whose code comes a moment after the case's page. */
export const CopyChatChoice = partOfPage(() =>
  import('./copy-chat-choice').then((m) => m.CopyChatChoice),
);
