'use client';

import type { ReactNode } from 'react';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** The question of `useFormGuard()` before what was typed is lost, in a file fetched by itself. */
export function LeaveGuard({ unsaved }: { unsaved: boolean }): ReactNode {
  return useLeaveGuard(unsaved).question;
}
