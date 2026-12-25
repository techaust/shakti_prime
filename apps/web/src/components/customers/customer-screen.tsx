'use client';

import type { CustomerHeaderDto, CustomerWorkDto } from '@shakti/contracts';
import { Button, StatusBadge, type ReturnFocusTo } from '@shakti/ui';
import { CallIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import { CUSTOMER_PAGE_VIEWS, customerHref, type CustomerPageView } from '../../screens/customers';
import { workTone } from '../../screens/customers-list';
import { leadPageHref } from '../../screens/lead-page';
import { dealerOrderHref, orderHref } from '../../screens/orders';
import { projectHref } from '../../screens/projects';
import { quoteBuilderHref } from '../../screens/quotes';
import { SignalPlace } from '../calling/signal-place';
import { usePart } from '../screens/use-part';
import type { UploadLimitView } from '../companies/branding-dialog';
import { PageMore } from '../shell/page-more';
import { PageLayout } from '../shell/page-layout';
import type { CustomerQuestion } from './customer-question';
import { useWorkWords } from './work-badge';

// The dialogs load on first use, so the page ships only what it shows.
const loadQuestion = () => import('./customer-question').then((m) => m.CustomerQuestionDialog);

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
  notice,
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
  /** What whoever opens the customer is told first, drawn on the server: `ErasureWaitsLine`. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('customerPage');
  const kinds = useTranslations('leads.accountType');
  const blocks = useTranslations('leadsList.cannotCall');
  const nav = useTranslations('nav');
  const router = useRouter();
  const workWords = useWorkWords();
  const { accountId, entityId, name, callLeadId, open } = header;
  const [asked, setAsked] = useState<{
    question: CustomerQuestion;
    time: number;
    /** What opened it, where it is still there after. */
    from: HTMLElement | null;
  }>();
  const { Part: CustomerQuestionDialog, open: openPart } = usePart(loadQuestion);
  const [more, setMore] = useState<HTMLSpanElement | null>(null);

  const asks = useMemo<Asks>(
    () => ({
      ask: (question, from = null) => {
        const pressed = from ?? more;
        openPart(pressed === null ? [] : [pressed], () => {
          setAsked((before) => ({ question, time: (before?.time ?? 0) + 1, from }));
        });
      },
      changed: () => {
        router.refresh();
      },
    }),
    [router, openPart, more],
  );
  const close = () => {
    setAsked(undefined);
  };
  const returnFocusTo: ReturnFocusTo = () => [
    asked?.from ?? null,
    more?.querySelector('button') ?? null,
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
  const newLeadLink = `/leads/new?customer=${accountId}&company=${String(entityId)}` as const;
  const newLead = rights.newLead && header.canWorkLeads;
  const idle = call === undefined && quote === undefined && !header.canOrder;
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
    // With nothing open, what they ask for next is a new lead.
    ...(idle && newLead
      ? [
          {
            id: 'newLead',
            node: (main: boolean) => (
              <Button asChild variant={main ? 'primary' : 'secondary'}>
                <Link href={newLeadLink}>{t('actions.newLead')}</Link>
              </Button>
            ),
          },
        ]
      : []),
    // Whoever can do nothing else with them comes for this: it is the Inventory Manager's button.
    ...(idle && !newLead && rights.claim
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
    ...(newLead && !shown.has('newLead')
      ? [{ id: 'newLead', label: t('actions.newLead'), href: newLeadLink }]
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
    <PageLayout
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
          <span ref={setMore} className="flex">
            <PageMore label={t('more', { name })} items={items} />
          </span>
        )
      }
      tabs={
        <>
          {notice}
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
      {asked === undefined || CustomerQuestionDialog === undefined ? null : (
        <CustomerQuestionDialog
          // Each opening reads the customer anew.
          key={asked.time}
          question={asked.question}
          accountId={accountId}
          entityId={entityId}
          name={name}
          proofLimit={proofLimit}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onChanged={asks.changed}
        />
      )}
    </PageLayout>
  );
}
