'use client';

import type { CallLeadDto } from '@shakti/contracts';
import { Button, cn, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

/*
 * Whose name stands over a lead's number (the lead's word of 24-12-2026): the person who asked, who
 * the number is, with the customer under it when that is another. A lead that names nobody is worked
 * through its customer, and says that it is not known who asked. One place, for the lead's own
 * heading and for every list a lead is called from.
 */

// Fetched when the button is neared, so a page ships only what it shows; one that does not arrive
// is said, and never takes the page and a call in progress with it.
const loadDialog = () => import('../leads/who-asked-dialog').then((m) => m.WhoAskedDialog);

interface LeadNames {
  customerName: string;
  /** Who asked; null when the lead names nobody. */
  askedBy: string | null;
}

/** The name over the lead's number. */
export function nameOver(lead: LeadNames): string {
  return lead.askedBy ?? lead.customerName;
}

/** What stands under that name: the customer, when another, or that it is not known who asked. */
export function useNameUnder(): (lead: LeadNames) => string | null {
  const t = useTranslations('calling.lead');
  return ({ customerName, askedBy }) =>
    askedBy === null
      ? t('askerUnknown')
      : askedBy === customerName
        ? null
        : t('customerIs', { name: customerName });
}

/** The two names of a lead in a list, each on its own line. */
export function LeadNamesInList({ lead, muted }: { lead: LeadNames; muted?: string }) {
  const under = useNameUnder()(lead);
  return (
    <span className="flex w-full min-w-0 flex-col">
      <span className="truncate font-medium">{nameOver(lead)}</span>
      {under === null ? null : (
        <span className={cn(muted ?? 'text-text-muted', 'truncate text-sm font-normal')}>
          {under}
        </span>
      )}
    </span>
  );
}

/** The names of a lead as `nameOver()` reads them. */
export function namesOf(lead: Pick<CallLeadDto, 'customerName' | 'askedBy'>): LeadNames {
  return { customerName: lead.customerName, askedBy: lead.askedBy?.name ?? null };
}

/**
 * The way to "Who asked?" on a lead, for whoever may work it, under the words the place needs: who
 * asked, or a number that is missing, which the same question adds.
 */
export function SayWhoAsked({
  lead,
  words,
  onSet,
}: {
  lead: Pick<CallLeadDto, 'entityId' | 'opportunityId' | 'canSayWhoAsked'>;
  words: 'whoAsked' | 'addNumber';
  /** Told once it is saved, so that the page reads the lead again. */
  onSet: () => void;
}) {
  const t = useTranslations('calling.lead');
  const common = useTranslations('common');
  const button = useRef<HTMLButtonElement>(null);
  const [Dialog, setDialog] = useState<Awaited<ReturnType<typeof loadDialog>>>();
  // The question is about the lead it was opened on; another one opened meanwhile takes it away.
  const [asked, setAsked] = useState<string>();
  if (!lead.canSayWhoAsked) return null;
  const close = () => {
    setAsked(undefined);
  };
  const near = () => {
    loadDialog().catch(() => undefined);
  };
  return (
    <>
      <Button
        ref={button}
        size="sm"
        variant="link"
        className="self-start"
        onPointerEnter={near}
        onFocus={near}
        onClick={() => {
          setAsked(lead.opportunityId);
          if (Dialog !== undefined) return;
          loadDialog().then(
            (part) => {
              setDialog(() => part);
            },
            () => {
              close();
              toast.error(common('openFailed'));
            },
          );
        }}
      >
        {t(words)}
      </Button>
      {Dialog === undefined || asked !== lead.opportunityId ? null : (
        <Dialog
          lead={{ entityId: lead.entityId, opportunityId: lead.opportunityId }}
          returnFocusTo={() => [button.current]}
          onCancel={close}
          onSet={() => {
            close();
            onSet();
          }}
        />
      )}
    </>
  );
}

/**
 * Under the name of a lead's own page: the customer, or that nobody is named and whose number it
 * then is, and that another person asked on the number, with the name they gave while it is kept.
 */
export function WhoAsked({ lead, onSet }: { lead: CallLeadDto; onSet: () => void }) {
  const t = useTranslations('calling.lead');
  const under = useNameUnder()(namesOf(lead));
  const { askedBy, anotherAsked, contactName } = lead;
  const words = [
    under,
    askedBy !== null || !contactName || lead.phoneLast4 === null
      ? null
      : t('whoseNumber', { name: contactName }),
    anotherAsked === null
      ? null
      : anotherAsked.name === null
        ? t('anotherAsked')
        : t('anotherAskedNamed', { name: anotherAsked.name }),
  ].filter((part) => part !== null);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {words.length === 0 ? null : <p className="min-w-0 break-words">{words.join(' ')}</p>}
      <SayWhoAsked lead={lead} words="whoAsked" onSet={onSet} />
    </div>
  );
}
