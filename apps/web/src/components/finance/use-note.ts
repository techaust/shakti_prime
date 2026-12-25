'use client';

import { useState } from 'react';
import { MONEY_NOTE_MAX, MONEY_NOTE_MIN } from '../../screens/contract-values';

/** The box for how money was settled, or why that is taken back, and what is said of a short one. */
export function useNote(label: string, helper: string | undefined, missingText: string) {
  const [short, setShort] = useState(false);
  return {
    short: short ? missingText : undefined,
    startAnew: () => {
      setShort(false);
    },
    /** Whether the note says enough to go on. */
    enough: (note: string) => {
      setShort(note.length < MONEY_NOTE_MIN);
      return note.length >= MONEY_NOTE_MIN;
    },
    reason: {
      label,
      ...(helper === undefined ? {} : { helper }),
      required: true,
      maxLength: MONEY_NOTE_MAX,
      missingText,
    },
  };
}
