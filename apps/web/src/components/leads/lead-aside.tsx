'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { CopilotPanel } from '../../screens/copilot/copilot-panel';
import type { CopilotState } from '../../screens/copilot/use-copilot';
import { LastContact, LeadFacts } from './lead-side';

/** Beside the open tab of a lead: the Co-pilot, the lead in short and the last contact. */
export function LeadAside({
  lead,
  copilot,
  leaving,
  keys,
}: {
  lead: LeadPageDto;
  copilot: CopilotState;
  leaving: boolean;
  keys: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <CopilotPanel copilot={copilot} leaving={leaving} keys={keys} />
      <LeadFacts lead={lead} />
      <LastContact lead={lead} />
    </div>
  );
}
