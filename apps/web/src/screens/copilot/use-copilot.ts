'use client';

import type { CopilotPanelDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { loadCopilotPanel, requestCopilotBrief } from '../../actions/copilot';
import { useCommand, useQuery } from '../../components/screens/use-command';

// What the Co-pilot has for the open lead, apart from its panel (`copilot-panel.tsx`), whose code
// comes after the page: the outcome buttons and More need this at once.

/** How often the panel reads the lead's notes again while it is open, and for how long. */
const POLL_MS = 20_000;
const POLL_LIMIT = 30;
/** After a brief is asked for: how often the panel looks for it, and how many times. */
const BRIEF_POLL_MS = 4_000;
const BRIEF_POLL_LIMIT = 20;

export interface CopilotLead {
  entityId: number;
  opportunityId: string;
}

/** The panel's state for the open lead, shared with the outcome buttons it marks. */
export interface CopilotState {
  lead: CopilotLead | null;
  panel: CopilotPanelDto | undefined;
  /** The outcome to mark in the call log; never logged by the Co-pilot. */
  preselectId: string | null;
  load: ReturnType<typeof useQuery<CopilotPanelDto>>;
  reload: () => void;
  /** The caller asked for a brief that has not arrived yet. */
  briefComing: boolean;
  /** Asks for a brief of the customer before the call (More); undefined while it cannot be asked. */
  askBrief: (() => void) | undefined;
  askFailure: ReturnType<typeof useQuery>['failure'];
}

/** The Co-pilot's panel of `lead`, read when the lead opens and every 20 seconds after. */
export function useCopilot(lead: CopilotLead | null): CopilotState {
  const load = useQuery<CopilotPanelDto>();
  const [panel, setPanel] = useState<CopilotPanelDto>();
  // When the caller asked for a brief, and on which lead.
  const [asked, setAsked] = useState<{ opportunityId: string; at: number }>();
  const entityId = lead?.entityId;
  const opportunityId = lead?.opportunityId;
  const { load: read } = load;

  const reload = useCallback(() => {
    if (entityId === undefined || opportunityId === undefined) return;
    read(
      () => loadCopilotPanel({ entityId, opportunityId }),
      (data) => {
        setPanel(data);
      },
    );
  }, [read, entityId, opportunityId]);

  useEffect(() => {
    if (opportunityId === undefined) return undefined;
    reload();
    let polls = 0;
    const timer = window.setInterval(() => {
      polls += 1;
      if (polls > POLL_LIMIT) window.clearInterval(timer);
      else if (document.visibilityState === 'visible') reload();
    }, POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [opportunityId, reload]);

  // Another lead's panel is never shown while this one's is read.
  const current = panel?.opportunityId === opportunityId ? panel : undefined;
  // A brief asked for is looked for more often until it arrives.
  const brief = current?.brief ?? null;
  const briefAt = brief === null ? 0 : Date.parse(brief.createdAt);
  const askedAt =
    asked !== undefined && asked.opportunityId === opportunityId ? asked.at : undefined;
  const waiting = askedAt !== undefined && briefAt < askedAt;
  useEffect(() => {
    if (!waiting) return undefined;
    let polls = 0;
    const timer = window.setInterval(() => {
      polls += 1;
      if (polls > BRIEF_POLL_LIMIT) {
        window.clearInterval(timer);
        setAsked(undefined);
      } else reload();
    }, BRIEF_POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, reload]);

  const setAskedAt = useCallback(
    (at: number | undefined) => {
      setAsked(at === undefined || opportunityId === undefined ? undefined : { opportunityId, at });
    },
    [opportunityId],
  );
  const t = useTranslations('agents.copilot');
  const ask = useCommand(requestCopilotBrief, opportunityId);
  const canAsk = current?.nextBriefAt === null && !waiting && !ask.pending;
  return {
    lead,
    panel: current,
    preselectId: current?.preselectDispositionId ?? null,
    load,
    reload,
    briefComing: waiting,
    askBrief:
      canAsk && entityId !== undefined && opportunityId !== undefined
        ? () => {
            ask.run({ entityId, opportunityId }, () => {
              setAskedAt(Date.now());
              toast.success(t('briefAsked'));
            });
          }
        : undefined,
    askFailure: ask.failure,
  };
}
