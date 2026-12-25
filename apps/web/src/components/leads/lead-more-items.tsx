'use client';

import type { LeadPageDto } from '@shakti/contracts';
import type { DropdownMenuParts } from '@shakti/ui';
import { MoreItems, type MoreItem } from '@shakti/ui/more-items';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { customerHref } from '../../screens/customers';
import type { LeadAsk } from './answered-question';
import type { LeadQuestion } from './lead-questions';

/** Where a customer's messages open: here, as a tab that may be open, or on the lead's own page. */
export type MessagesPlace = { onSelect: () => void; open: boolean } | { href: Route };

export interface LeadMoreProps {
  lead: LeadPageDto;
  /**
   * More of Calling, where an outcome does what a question would: that is left out here, and going
   * on to the next lead comes first, while there is one.
   */
  calling?: { onSkip: (() => void) | undefined } | undefined;
  /** Has the assistant write its short summary of the customer; left out while it cannot. */
  askSummary: (() => void) | undefined;
  /** Where the customer's messages open; left out where a button offers them, or there are none. */
  messages: MessagesPlace | undefined;
  ask: (question: LeadAsk) => void;
}

/**
 * What stands under More on a lead (docs/runs/phase7/vs-leads.md, points 2 and 3), by the one read's
 * `can`. It comes with the menu itself, as nobody sees it before More is pressed.
 */
export function LeadMoreItems({
  menu,
  lead,
  calling,
  askSummary,
  messages,
  ask,
}: LeadMoreProps & { menu: DropdownMenuParts }) {
  const t = useTranslations('leadPage.actions');
  const words = useTranslations('calling');
  const { can } = lead;
  const open = lead.state === 'open';
  const live = open || lead.state === 'nurture';
  const item = (question: LeadQuestion, offered: boolean, serious = false): MoreItem[] =>
    offered
      ? [
          {
            id: question,
            label: t(question),
            ...(serious ? { serious } : {}),
            onSelect: () => {
              ask(question);
            },
          },
        ]
      : [];

  const items: MoreItem[] = [
    ...(calling?.onSkip === undefined
      ? []
      : [{ id: 'skip', label: words('skip'), onSelect: calling.onSkip }]),
    ...(askSummary === undefined
      ? []
      : [{ id: 'summary', label: t('summary'), onSelect: askSummary }]),
    ...(messages === undefined
      ? []
      : [
          {
            id: 'message',
            label: t(can.message ? 'message' : 'readMessages'),
            ...('href' in messages ? messages : { onSelect: messages.onSelect }),
          },
        ]),
    // Whoever asked for no more calls gets no call back and no follow-up calls either.
    { id: 'customer', label: t('customer'), href: customerHref(lead.accountId, lead.entityId) },
    ...item('callBack', calling === undefined && can.write && live && !lead.consentWithdrawn),
    ...item('move', calling === undefined && can.write && open),
    ...item('give', can.assign && live),
    ...item('later', can.write && open && !lead.consentWithdrawn),
    ...item('reopen', can.write && lead.state === 'nurture'),
    ...item('win', calling === undefined && can.write && open && lead.sold),
    // On Calling an outcome closes a lead, but none can be given once the customer asked for no calls.
    ...item('lose', (calling === undefined || lead.consentWithdrawn) && can.write && live, true),
    ...(calling !== undefined && can.write && can.log && !lead.consentWithdrawn
      ? [
          {
            id: 'stop',
            label: words('stopCalls'),
            serious: true,
            onSelect: () => {
              ask('stopCalls');
            },
          },
        ]
      : []),
  ];
  return (
    <MoreItems
      menu={menu}
      items={items}
      linkAs={Link as ComponentProps<typeof MoreItems>['linkAs']}
    />
  );
}
