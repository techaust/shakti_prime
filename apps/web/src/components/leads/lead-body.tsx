import type { LeadPageDto, SizingDto } from '@shakti/contracts';
import type { RefObject } from 'react';
import type { LeadPageTab } from '../../screens/lead-page';
import type { useCallLogging } from '../converting/use-call-logging';
import type { LeadQuestion } from './lead-questions';

/**
 * One lead as the lead's own page and Converting show it (docs/runs/phase7/vs-leads.md, point 2).
 * Everything it shows and everything it offers comes from the one read (`loadLeadPage`, with its
 * `can`), so the two places cannot differ in what a person may do.
 */
export interface LeadBodyProps {
  lead: LeadPageDto;
  /** The open tab, which the page keeps in its address. */
  tab: LeadPageTab;
  onTab: (tab: LeadPageTab) => void;
  /**
   * Make a quote is open, under the band where the tabs were; opened by the page's button or key.
   */
  quoting: boolean;
  onQuoting: (open: boolean) => void;
  /**
   * The call of the page, which outlives a change of tab and of lead: the bar is drawn with its
   * `barKey`, above the tabs, and only its Call button stands in the page's header.
   */
  calling: ReturnType<typeof useCallLogging>;
  /** Asks one of the lead's questions; the page mounts it, since its header asks them too. */
  onAsk: (question: LeadQuestion) => void;
  /** Told of each change saved here (a call, a size, a quote), so the page reads the lead again. */
  onChanged: (sizing?: SizingDto) => void;
  /** The lead is being read again. */
  pending: boolean;
  /** The lead's name, which takes the focus when Converting opens another lead. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}
