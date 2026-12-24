'use client';

import type { Account360Dto, CustomerHeaderDto, CustomerWorkDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
  StatusBadge,
  type ReturnFocusTo,
} from '@shakti/ui';
import { CallIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, use, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadAccount360 } from '../../actions/crm';
import { CUSTOMER_PAGE_VIEWS, customerHref, type CustomerPageView } from '../../screens/customers';
import { workTone } from '../../screens/customers-list';
import { leadPageHref } from '../../screens/lead-page';
import { dealerOrderHref, orderHref } from '../../screens/orders';
import { projectHref } from '../../screens/projects';
import { quoteBuilderHref } from '../../screens/quotes';
import { warrantyClaimHref } from '../../screens/warranty';
import { SignalPlace } from '../calling/signal';
import type { UploadLimitView } from '../companies/branding-dialog';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { PageMore } from '../shell/page-more';
import { Page } from '../shell/page';
import type { CustomerDialogKind } from './customer-dialogs';
import { useWorkWords } from './work-badge';

// The dialogs load on first use, so the page ships only what it shows.
const CustomerDialog = dynamic(() => import('./customer-dialogs').then((m) => m.CustomerDialog));
const RaiseClaimDialog = dynamic(() =>
  import('../inventory/warranty-dialogs').then((m) => m.RaiseClaimDialog),
);

/** What a view or the menu opens: a change to the customer, or a warranty claim of theirs. */
export type CustomerQuestion = CustomerDialogKind | { kind: 'claim' };

interface Asks {
  /** Opens a dialog of the page; the focus comes back to `opener`, or to More without one. */
  ask: (question: CustomerQuestion, opener?: HTMLElement | null) => void;
  /** Reads the page again, once something on it was changed. */
  changed: () => void;
}
const AskContext = createContext<Asks | undefined>(undefined);

/** How a view of the page opens its dialogs and says that something changed. */
export function useCustomerAsk(): Asks {
  const asks = use(AskContext);
  if (asks === undefined) throw new Error('a view of a customer stands in its page');
  return asks;
}

/** The page of the thing that is open: a lead, an order or a project. */
export function workHref(work: CustomerWorkDto, entityId: number): Route {
  switch (work.kind) {
    case 'lead':
      return leadPageHref(entityId, work.id);
    case 'order':
      return orderHref(entityId, work.id);
    case 'project':
      return projectHref(entityId, work.id);
  }
}

/**
 * A customer's page (docs/runs/phase7/vs-customers.md, point 13): who they are and who looks after
 * them, the one thing that presses most, and five views in the address, each reading only its own
 * part. Call is the main button and Make a quote beside it; the rest of what can be done is under
 * More, each by the right it has. After a change the open view is read again.
 */
export function CustomerScreen({
  header,
  view,
  companies,
  showCompany,
  rights,
  proofLimit,
  children,
}: {
  header: CustomerHeaderDto;
  view: CustomerPageView;
  companies: Readonly<Record<number, string>>;
  /** Several companies are viewed, so the page says for which it stands. */
  showCompany: boolean;
  rights: {
    /** The reader sees papers, and so their view. */
    papers: boolean;
    /** May start a warranty claim for the company shown (`inventory.warranty.write`). */
    claim: boolean;
    /** May add a lead: `crm.lead.write` and `crm.account.write`. */
    newLead: boolean;
  };
  /** The limits of proof of consent, for whoever may record consent. */
  proofLimit: UploadLimitView | undefined;
  children: ReactNode;
}) {
  const t = useTranslations('customerPage');
  const kinds = useTranslations('leads.accountType');
  const blocks = useTranslations('leadsList.cannotCall');
  const nav = useTranslations('nav');
  const common = useTranslations('common');
  const router = useRouter();
  const workWords = useWorkWords();
  const { accountId, entityId, name, callLeadId, open } = header;
  const [asked, setAsked] = useState<CustomerQuestion>();
  const [whole, setWhole] = useState<Account360Dto>();
  const { load, failure } = useQuery<Account360Dto>();
  const more = useRef<HTMLSpanElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const asks = useMemo<Asks>(
    () => ({
      ask: (question, from = null) => {
        opener.current = from;
        setWhole(undefined);
        setAsked(question);
        // The dialogs work on the customer as they stand now, which no view reads whole.
        load(() => loadAccount360({ accountId, entityId }), setWhole);
      },
      changed: () => {
        router.refresh();
      },
    }),
    [load, router, accountId, entityId],
  );
  const close = () => {
    setAsked(undefined);
  };
  const returnFocusTo: ReturnFocusTo = () => [
    opener.current,
    more.current?.querySelector('button') ?? null,
  ];

  const ask = (id: string, question: CustomerQuestion, label: string): MoreItem => ({
    id,
    label,
    onSelect: () => {
      asks.ask(question);
    },
  });
  const call = callLeadId !== null && header.callBlock === null ? callLeadId : undefined;
  const quote = header.canQuote && callLeadId !== null ? callLeadId : undefined;
  const orderLink = dealerOrderHref(entityId, accountId);
  // One main button and one beside it: Call and a quote, or what this reader can do instead.
  const buttons: { id: string; node: (main: boolean) => ReactNode }[] = [
    ...(call === undefined
      ? []
      : [
          {
            id: 'call',
            node: (main: boolean) => (
              <Button asChild variant={main ? 'primary' : 'secondary'}>
                <Link href={leadPageHref(entityId, call)}>
                  <CallIcon aria-hidden />
                  {t('call')}
                </Link>
              </Button>
            ),
          },
        ]),
    ...(quote === undefined
      ? []
      : [
          {
            id: 'quote',
            node: (main: boolean) => (
              <Button asChild variant={main ? 'primary' : 'secondary'}>
                <Link href={quoteBuilderHref(entityId, quote)}>
                  <QuotesIcon aria-hidden />
                  {t('quote')}
                </Link>
              </Button>
            ),
          },
        ]),
    ...(header.canOrder
      ? [
          {
            id: 'order',
            node: (main: boolean) => (
              <Button asChild variant={main ? 'primary' : 'secondary'}>
                <Link href={orderLink}>{t('order')}</Link>
              </Button>
            ),
          },
        ]
      : []),
    // Whoever can do nothing else with them comes for this: it is the Inventory Manager's button.
    ...(rights.claim && call === undefined && quote === undefined && !header.canOrder
      ? [
          {
            id: 'claim',
            node: (main: boolean) => (
              <Button
                variant={main ? 'primary' : 'secondary'}
                onClick={(event) => {
                  asks.ask({ kind: 'claim' }, event.currentTarget);
                }}
              >
                {t('actions.claim')}
              </Button>
            ),
          },
        ]
      : []),
  ];
  const [main, beside] = buttons;
  const shown = new Set([main?.id, beside?.id]);
  const items: MoreItem[] = [
    ...(rights.newLead && header.canWorkLeads
      ? [
          {
            id: 'newLead',
            label: t('actions.newLead'),
            href: `/leads/new?customer=${accountId}&company=${String(entityId)}`,
          },
        ]
      : []),
    ...(header.canOrder && !shown.has('order')
      ? [{ id: 'order', label: t('actions.order'), href: orderLink }]
      : []),
    ...(header.canWorkLeads
      ? [
          ask('task', { kind: 'task' }, t('actions.task')),
          ask('note', { kind: 'note' }, t('actions.note')),
        ]
      : []),
    ...(rights.papers && view !== 'papers'
      ? [
          {
            id: 'paper',
            label: t('actions.paper'),
            href: customerHref(accountId, entityId, 'papers'),
          },
        ]
      : []),
    ...(header.readsLeads && view !== 'history'
      ? [
          {
            id: 'messages',
            label: t('actions.messages'),
            href: `${customerHref(accountId, entityId, 'history')}#whatsapp-chats`,
          },
        ]
      : []),
    ...(header.canEdit ? [ask('edit', { kind: 'account' }, t('actions.edit'))] : []),
    ...(header.canSetTier ? [ask('tier', { kind: 'tier' }, t('actions.tier'))] : []),
    ...(rights.claim && !shown.has('claim')
      ? [ask('claim', { kind: 'claim' }, t('actions.claim'))]
      : []),
  ];

  const place = {
    kind: kinds(header.type),
    village: header.village ?? '',
    name: header.owner?.name ?? '',
  };
  const where = header.village === null;
  const line = t(
    header.owner?.name == null
      ? where
        ? 'placeNobodyNoVillage'
        : 'placeNobody'
      : where
        ? 'placeNoVillage'
        : 'place',
    place,
  );
  const views = CUSTOMER_PAGE_VIEWS.filter((one) => one !== 'papers' || rights.papers);
  const viewName = (one: CustomerPageView) =>
    t(one === 'orders' && !header.readsLeads ? 'view.ordersOnly' : `view.${one}`);

  return (
    <Page
      width="detail"
      back={{ href: '/customers', label: nav('customers') }}
      title={name}
      description={
        showCompany
          ? `${line.replace(/\.$/, '')}. ${t('inCompany', { company: companies[entityId] ?? '' })}`
          : line
      }
      {...(callLeadId !== null && header.callBlock !== null
        ? { badge: <StatusBadge tone="warning">{blocks(header.callBlock)}</StatusBadge> }
        : {})}
      {...(main === undefined ? {} : { primary: main.node(true) })}
      {...(beside === undefined ? {} : { secondary: beside.node(false) })}
      more={
        items.length === 0 ? null : (
          <span ref={more} className="flex">
            <PageMore label={t('more', { name })} items={items} />
          </span>
        )
      }
      tabs={
        <>
          {open === null ? null : (
            <WaitBand
              tone={workTone(open) === 'danger' ? 'you' : 'others'}
              title={workWords(open)}
              detail={
                open.kind === 'lead'
                  ? t('bandLead', { lead: open.pipelineName, stage: open.stageName })
                  : open.kind === 'order'
                    ? t('bandOrder', { number: open.soNo })
                    : t('bandProject', { number: open.projectNo })
              }
              action={
                <Button asChild variant="secondary">
                  <Link href={workHref(open, entityId)}>
                    {t(
                      open.kind === 'lead'
                        ? 'openLead'
                        : open.kind === 'order'
                          ? 'openOrder'
                          : 'openProject',
                    )}
                  </Link>
                </Button>
              }
            />
          )}
          <PageTabs label={t('viewsLabel')}>
            {views.map((one) => (
              <PageTab
                key={one}
                asChild
                current={one === view}
                {...(one === 'open' ? { count: header.openCount } : {})}
              >
                <Link href={customerHref(accountId, entityId, one)}>{viewName(one)}</Link>
              </PageTab>
            ))}
          </PageTabs>
        </>
      }
    >
      <SignalPlace>
        <AskContext value={asks}>{children}</AskContext>
      </SignalPlace>
      {asked === undefined ? null : whole === undefined ? (
        <Dialog
          open
          onOpenChange={(is) => {
            if (!is) close();
          }}
        >
          <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <DialogHeader>
              <DialogTitle>{name}</DialogTitle>
              <DialogDescription>
                {t(failure === undefined ? 'opening' : 'notOpened')}
              </DialogDescription>
            </DialogHeader>
            {failure === undefined ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <>
                <FailureMessage failure={failure} />
                <DialogFooter>
                  <Button
                    onClick={() => {
                      asks.ask(asked, opener.current);
                    }}
                  >
                    {t('tryAgain')}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      ) : asked.kind === 'claim' ? (
        <RaiseClaimDialog
          entityId={entityId}
          on={{ kind: 'customer', accountId, sites: whole.sites }}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={(claim) => {
            close();
            router.push(warrantyClaimHref(claim.entityId, claim.id));
          }}
        />
      ) : (
        <CustomerDialog
          dialog={asked}
          view={whole}
          proofLimit={proofLimit}
          returnFocusTo={returnFocusTo}
          onDone={() => {
            close();
            asks.changed();
          }}
          onCancel={close}
        />
      )}
    </Page>
  );
}
