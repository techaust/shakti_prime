'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { CopilotPanel } from '../../screens/copilot/copilot-panel';
import type { CopilotState } from '../../screens/copilot/use-copilot';
import { AboutLead, LastThings } from '../leads/lead-side';
import { ExitChecks } from './exit-checks';

/**
 * Calling below the outcomes: what a converter needs to know first and the last contact, with the
 * Co-pilot and the customer beside them.
 */
export function CallingDetails({
  lead,
  copilot,
  leaving,
  keys,
  onAdded,
}: {
  lead: LeadPageDto;
  copilot: CopilotState;
  leaving: boolean;
  keys: boolean;
  /** Something that was missing is written down. */
  onAdded: () => void;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-x-9 gap-y-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
      <div className="flex min-w-0 flex-col gap-8">
        <ExitChecks lead={lead} onAdded={onAdded} />
        <LastThings lead={lead} />
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        <CopilotPanel copilot={copilot} leaving={leaving} keys={keys} />
        <AboutLead lead={lead} />
      </div>
    </div>
  );
}
