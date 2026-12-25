'use client';

import type {
  Account360Dto,
  AccountDuplicatesDto,
  AccountLoanRowDto,
  CustomerLeadDto,
  OrderWithoutPricesRowDto,
  TimelinePageDto,
} from '@shakti/contracts';
import {
  Button,
  EmptyState,
  Skeleton,
  StatusBadge,
  toast,
  useDeferredPart,
  type ButtonProps,
  type StatusTone,
} from '@shakti/ui';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  createContext,
  lazy,
  Suspense,
  use,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  cancelTask,
  completeTask,
  listTimeline,
  loadAccount360,
  untagLead,
} from '../../actions/crm';
import { openFile } from '../../actions/files';
import { AccountLoans } from '../loans/account-loans';
import {
  ACCOUNT_TYPES,
  CONSENT_CHANNELS,
  CONSENT_PURPOSES,
  OPPORTUNITY_STATES,
  TASK_KINDS,
} from '../../screens/contract-values';
import { customerHref, isOneOf as oneOf } from '../../screens/customers';
import { formatDate, formatDateTime, formatPhone, formatRupees } from '../../screens/format';
import { dealerOrderHref, ORDER_STATE_TONE, orderHref } from '../../screens/orders';
import { QUOTE_STATE_TONE, quoteBuilderHref, quoteHref } from '../../screens/quotes';
import { Page } from '../shell/page';
import type { UploadLimitView } from '../companies/branding-dialog';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { usePartOnPress } from '../screens/use-part-on-press';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { TimelineRow } from './timeline-row';
import type { CustomerDialog, CustomerDialogKind } from './customer-dialogs';
import { RaiseClaimButton } from '../inventory/raise-claim-button';

// What a press opens is fetched by that press, so the page ships only what it shows.
const loadDialog = () => import('./customer-dialogs').then((m) => m.CustomerDialog);
const loadSizing = () => import('../sizing/sizing-panel').then((m) => m.SizingPanel);
const loadDetails = () => import('../leads/qualification-card').then((m) => m.QualificationCard);
/**
 * A part that stands on the page from the start. The server draws it, and its code comes a moment
 * after the page's own: by React's `lazy`, as `next/dynamic` alone would put some 2 kB into the
 * first load. When it cannot come, a sentence and a way to ask again stand in its place.
 */
function partOfPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  return function PartOfPage(props: P) {
    const fetched = (): ComponentType<P> =>
      lazy<ComponentType<P>>(() =>
        load().then(
          (part) => ({ default: part }),
          (): { default: ComponentType<P> } => ({
            default: () => (
              <NotHere
                onAgain={() => {
                  setPart(fetched);
                }}
              />
            ),
          }),
        ),
      );
    const [Part, setPart] = useState<ComponentType<P>>(fetched);
    return (
      <Suspense fallback={<Skeleton className="h-40" />}>
        <Part {...props} />
      </Suspense>
    );
  };
}

function NotHere({ onAgain }: { onAgain: () => void }) {
  const common = useTranslations('common');
  const signal = useTranslations('signal');
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-danger">
        {common('openFailed')}
      </p>
      <Button variant="secondary" onClick={onAgain}>
        {signal('retry')}
      </Button>
    </div>
  );
}

/** The duplicate cards, for a customer that has one (CRM-03). */
const AccountDuplicates = partOfPage(() =>
  import('../duplicates/account-duplicates').then((m) => m.AccountDuplicates),
);
/** J3: the customer's documents and requirements (docs/03-roadmap-appendix/phase4.md §6.3). */
const CustomerDocuments = partOfPage(() =>
  import('../documents/customer-documents').then((m) => m.CustomerDocuments),
);
/** The customer's WhatsApp chats (docs/03-roadmap-appendix/phase2.md §6.1), read when shown. */
const WhatsAppChats = partOfPage(() =>
  import('../../screens/messaging/whatsapp-chats').then((m) => m.WhatsAppChats),
);

const STATE_TONE: Record<CustomerLeadDto['state'], StatusTone> = {
  open: 'accent',
  nurture: 'info',
  won: 'success',
  lost: 'neutral',
};

/** One titled part of Account 360, with its actions on the right. */
function Section({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-h3">
          {title}
        </h2>
        {actions === undefined ? null : <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** What every dialog of the page is about, and what the page does once one has saved. */
const DialogContext = createContext<
  Pick<ComponentProps<typeof CustomerDialog>, 'view' | 'proofLimit' | 'onDone'> | undefined
>(undefined);

/**
 * A button and the dialog it opens. Each fetches the dialogs' code by itself and waits for it, so
 * that another one pressed meanwhile is not lost.
 */
function DialogButton({ dialog, ...button }: ButtonProps & { dialog: CustomerDialogKind }) {
  const { pending, opened, open, close } = usePartOnPress(loadDialog);
  const about = use(DialogContext);
  const Dialog = opened?.part;
  return (
    <>
      <Button
        {...button}
        pending={pending}
        onClick={(event) => {
          open(event.currentTarget);
        }}
      />
      {Dialog === undefined || about === undefined ? null : (
        <Dialog
          {...about}
          dialog={dialog}
          returnFocusTo={() => [opened?.button]}
          onDone={() => {
            close();
            about.onDone();
          }}
          onCancel={close}
        />
      )}
    </>
  );
}

/**
 * A button that unfolds a part of a lead under it, and folds it away again. The part takes no focus,
 * so it opens wherever the person is by the time it has come.
 */
function UnfoldButton<T>({
  load,
  shown,
  onShow,
  words,
  controls,
}: {
  load: () => Promise<T>;
  shown: boolean;
  /** Shows the part, or nothing. */
  onShow: (part: T | undefined) => void;
  words: { show: string; hide: string };
  /** The id of the place it unfolds in. */
  controls: string;
}) {
  const common = useTranslations('common');
  const { pending, request } = useDeferredPart(load);
  return (
    <Button
      size="sm"
      variant="ghost"
      pending={pending}
      aria-expanded={shown}
      aria-controls={controls}
      onClick={() => {
        if (shown) onShow(undefined);
        else {
          request([document], onShow, () => {
            toast.error(common('openFailed'));
          });
        }
      }}
    >
      {shown ? words.hide : words.show}
    </Button>
  );
}

/**
 * Account 360 (CRM-07): the customer as one company deals with them. The header, contacts with
 * their numbers in full, sites and consents on one side; leads with their tags, open tasks and the
 * history on the other; one column on a phone. Every change goes through its command, then the
 * page reads the customer again.
 */
export function AccountScreen({
  initial,
  companies,
  proofLimit,
  documentLimit,
  duplicates,
  canRaiseClaim = false,
  projects,
  loans,
  notice,
}: {
  initial: Account360Dto;
  companies: Record<number, string>;
  /** The limits of proof of consent, for a caller who may record consent. */
  proofLimit?: UploadLimitView;
  /** J3: the limits of a customer document, for a caller who reads documents. */
  documentLimit?: UploadLimitView;
  /** The customer's duplicate cards and the merges into it, when it has any. */
  duplicates?: AccountDuplicatesDto | undefined;
  /** R3: the caller raises warranty claims for the company shown (`inventory.warranty.write`). */
  canRaiseClaim?: boolean;
  /** What whoever opens the customer is told first, drawn on the server: `ErasureWaitsLine`. */
  notice?: ReactNode;
  /** J1: the customer's projects in this company, for a caller who reads projects. */
  projects?: ReactNode;
  /** J2: the customer's loans in this company, when the caller reads them. */
  loans?: readonly AccountLoanRowDto[] | undefined;
}) {
  const t = useTranslations('customers');
  const leadsT = useTranslations('leads');
  const [view, setView] = useState(initial);
  const refresh = useQuery<Account360Dto>();

  function reload() {
    refresh.load(
      () => loadAccount360({ accountId: view.account.id, entityId: view.entityId }),
      setView,
    );
  }

  const typeName = oneOf(ACCOUNT_TYPES, view.account.type)
    ? leadsT(`accountType.${view.account.type}`)
    : view.account.type;

  return (
    <DialogContext value={{ view, proofLimit, onDone: reload }}>
      <Page
        width="detail"
        title={view.account.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral">{typeName}</StatusBadge>
            <span>
              {view.ownerName === null
                ? t('account.nobody')
                : t('account.lookedAfterBy', { name: view.ownerName })}
            </span>
          </span>
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/customers">{t('account.back')}</Link>
            </Button>
            {canRaiseClaim ? (
              <RaiseClaimButton
                entityId={view.entityId}
                on={{ kind: 'customer', accountId: view.account.id, sites: view.sites }}
              />
            ) : null}
            {view.canSetTier ? (
              <DialogButton variant="secondary" dialog={{ kind: 'tier' }}>
                {t('account.setTier')}
              </DialogButton>
            ) : null}
            {view.canEdit ? (
              <DialogButton dialog={{ kind: 'account' }}>{t('account.edit')}</DialogButton>
            ) : null}
          </>
        }
      >
        <FailureMessage failure={refresh.failure} />
        {notice}
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Detail label={t('account.company')}>{companies[view.entityId] ?? ''}</Detail>
          <Detail label={t('account.gstin')}>{view.account.gstin ?? t('notRecorded')}</Detail>
          <Detail label={t('account.billingState')}>
            {view.account.billingStateCode ?? t('notRecorded')}
          </Detail>
          {/* A caller who does not read the price tiers is not told the tier's name. */}
          {view.account.tierId !== null && view.account.tierName === null ? null : (
            <Detail label={t('account.tier')}>
              {view.account.tierName ?? t('account.tierNone')}
            </Detail>
          )}
          {view.otherEntityIds.length === 0 ? null : (
            <Detail label={t('account.alsoWith')}>
              <span className="flex flex-wrap gap-x-3">
                {view.otherEntityIds.map((e) => (
                  <Link
                    key={e}
                    href={customerHref(view.account.id, e)}
                    className="text-accent-text hover:underline"
                  >
                    {companies[e] ?? String(e)}
                  </Link>
                ))}
              </span>
            </Detail>
          )}
        </dl>
        {view.canEdit ? null : (
          <p className="text-text-muted text-sm">
            {view.readsLeads ? t('account.readOnly') : t('account.readOnlyNoLeads')}
          </p>
        )}
        {duplicates === undefined ||
        (duplicates.candidates.length === 0 && duplicates.merges.length === 0) ? null : (
          <AccountDuplicates
            initial={duplicates}
            accountId={view.account.id}
            entityId={view.entityId}
            companies={companies}
            onChanged={reload}
          />
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            <Contacts view={view} />
            <Sites view={view} />
            <Consents view={view} />
            {documentLimit === undefined ? null : (
              <CustomerDocuments
                entityId={view.entityId}
                accountId={view.account.id}
                limit={documentLimit}
              />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {/* Whoever reads no lead has neither its leads nor its quotes, which are not "none". */}
            {view.readsLeads ? <Leads view={view} onChanged={reload} /> : null}
            <WhatsAppChats entityId={view.entityId} accountId={view.account.id} />
            {view.readsLeads ? <Quotes view={view} /> : null}
            <Orders view={view} />
            {projects}
            {loans === undefined ? null : <AccountLoans loans={loans} />}
            <Tasks view={view} onChanged={reload} />
            <Timeline key={view.timeline.items[0]?.id ?? 'empty'} view={view} />
          </div>
        </div>
      </Page>
    </DialogContext>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function Contacts({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const leadsT = useTranslations('leads');
  return (
    <Section id="account-contacts" title={t('contacts.sectionTitle')}>
      <ul className="flex flex-col gap-4">
        {view.contacts.map((c) => (
          <li key={c.id} className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium break-words">{c.name}</span>
              {view.canEdit ? (
                <DialogButton
                  size="sm"
                  variant="secondary"
                  dialog={{ kind: 'contact', contactId: c.id }}
                >
                  {t('contacts.edit')}
                </DialogButton>
              ) : null}
            </div>
            <span className="text-text-muted text-sm">
              {t(`contacts.role.${c.role}`)} · {leadsT(`language.${c.preferredLanguage}`)} ·{' '}
              {c.email ?? t('contacts.noEmail')}
            </span>
            <ul className="flex flex-col gap-1">
              {c.phones.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2">
                  {p.isDnd || view.callOptOut ? (
                    // A number on the do-not-disturb list, or one the dial rules refuse because
                    // the customer, or anyone holding a number of theirs, withdrew consent to calls
                    // (CRM-10, `app.call_opt_out()`), is shown, never offered for a call.
                    <span className="tabular-nums">{formatPhone(p.e164)}</span>
                  ) : (
                    <a
                      href={`tel:${p.e164}`}
                      className="text-accent-text tabular-nums hover:underline"
                    >
                      {formatPhone(p.e164)}
                    </a>
                  )}
                  {p.isPrimary ? (
                    <StatusBadge tone="accent">{t('contacts.main')}</StatusBadge>
                  ) : null}
                  {p.isWhatsapp ? (
                    <StatusBadge tone="neutral">{t('contacts.whatsapp')}</StatusBadge>
                  ) : null}
                  {p.isDnd ? <StatusBadge tone="warning">{t('contacts.dnd')}</StatusBadge> : null}
                  {view.callConsentWithdrawn ? (
                    <StatusBadge tone="warning">{t('contacts.noCalls')}</StatusBadge>
                  ) : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Sites({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const leadsT = useTranslations('leads');
  return (
    <Section
      id="account-sites"
      title={t('sites.sectionTitle')}
      actions={
        view.canEdit ? (
          <DialogButton size="sm" variant="secondary" dialog={{ kind: 'site' }}>
            {t('sites.add')}
          </DialogButton>
        ) : undefined
      }
    >
      {view.sites.length === 0 ? (
        <p className="text-text-muted">{t('sites.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {view.sites.map((s) => (
            <li key={s.id} className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{leadsT(`siteType.${s.type}`)}</span>
                {view.canEdit ? (
                  <DialogButton
                    size="sm"
                    variant="secondary"
                    dialog={{ kind: 'site', siteId: s.id }}
                  >
                    {t('sites.edit')}
                  </DialogButton>
                ) : null}
              </div>
              <span className="text-text-muted text-sm break-words">
                {[s.address, s.village, s.tehsil, s.district, s.pin]
                  .filter((part) => part !== null && part !== '')
                  .join(', ') || t('notRecorded')}
              </span>
              {s.pinNeedsReview ? (
                <span className="text-warning text-sm">{t('sites.pinNeedsReview')}</span>
              ) : null}
              {s.lat === null || s.lng === null ? null : (
                <span className="text-text-subtle text-xs tabular-nums">
                  {t('sites.location', { lat: s.lat.toFixed(5), lng: s.lng.toFixed(5) })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Consents({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const names = new Map(view.contacts.map((c) => [c.id, c.name]));
  return (
    <Section
      id="account-consents"
      title={t('consent.sectionTitle')}
      actions={
        view.canEdit ? (
          <DialogButton size="sm" variant="secondary" dialog={{ kind: 'consent' }}>
            {t('consent.record')}
          </DialogButton>
        ) : undefined
      }
    >
      {view.consents.length === 0 ? (
        <p className="text-text-muted">{t('consent.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {view.consents.map((c) => (
            <li key={c.id} className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {oneOf(CONSENT_CHANNELS, c.channel) ? t(`consent.channel.${c.channel}`) : ''}
                  {' · '}
                  {oneOf(CONSENT_PURPOSES, c.purpose) ? t(`consent.purpose.${c.purpose}`) : ''}
                </span>
                {c.withdrawnAt === null ? (
                  <StatusBadge tone="success">{t('consent.active')}</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">{t('consent.withdrawnBadge')}</StatusBadge>
                )}
              </div>
              <span className="text-text-muted text-sm">
                {names.get(c.contactId) ?? ''} · {t(`consent.source.${c.source}`)}
              </span>
              <span className="text-text-muted text-sm">
                {t('consent.given', {
                  when: formatDateTime(c.givenAt),
                  version: c.textVersion,
                })}
              </span>
              {c.evidenceFileId !== null ? (
                <ProofLink fileId={c.evidenceFileId} />
              ) : c.hasEvidence ? (
                <span className="text-text-muted text-sm">{t('consent.proofKept')}</span>
              ) : null}
              {c.withdrawnAt === null ? (
                view.canEdit ? (
                  <DialogButton
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    dialog={{ kind: 'withdraw', consentId: c.id }}
                  >
                    {t('consent.withdraw')}
                  </DialogButton>
                ) : null
              ) : (
                <span className="text-text-muted text-sm">
                  {t('consent.withdrawnOn', { when: formatDateTime(c.withdrawnAt) })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/**
 * Opens the proof of a consent in a new tab through a short-lived address. The tab is opened on
 * the click itself, so no pop-up blocker stops it; the address is filled in when it arrives.
 */
function ProofLink({ fileId }: { fileId: string }) {
  const t = useTranslations('customers');
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  return (
    <span className="flex flex-col gap-1">
      <Button
        variant="link"
        size="sm"
        className="self-start px-0"
        pending={opening}
        onClick={() => {
          const tab = window.open('about:blank', '_blank');
          if (tab !== null) tab.opener = null;
          setOpening(true);
          void settle(() => openFile(fileId)).then((result) => {
            setOpening(false);
            if (result.ok) {
              setFailure(undefined);
              if (tab === null) window.location.assign(result.data.url);
              else tab.location.href = result.data.url;
              return;
            }
            tab?.close();
            setFailure((previous) => ({
              error: result.error,
              reference: result.reference,
              attempt: (previous?.attempt ?? 0) + 1,
            }));
          });
        }}
      >
        {t('consent.open')}
      </Button>
      <FailureMessage failure={failure} />
    </span>
  );
}

/** A part of a lead that stands unfolded: which lead's, and the part. */
interface Unfolded<Load extends () => Promise<unknown>> {
  id: string;
  part: Awaited<ReturnType<Load>>;
}

function Leads({ view, onChanged }: { view: Account360Dto; onChanged: () => void }) {
  const t = useTranslations('customers');
  const leadsT = useTranslations('leads');
  const sizingT = useTranslations('sizing');
  const qualification = useTranslations('qualification');
  const untag = useCommand(untagLead);
  // The lead whose sizing panel is open, with the panel: one at a time.
  const [sizing, setSizing] = useState<Unfolded<typeof loadSizing>>();
  // The lead whose qualification details are open, one at a time.
  const [details, setDetails] = useState<Unfolded<typeof loadDetails>>();
  return (
    <Section id="account-leads" title={t('leads.sectionTitle')}>
      <FailureMessage failure={untag.failure} />
      {view.leads.length === 0 ? (
        <p className="text-text-muted">{t('leads.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {view.leads.map((l) => (
            <li
              key={l.id}
              className="border-border flex min-w-0 flex-col gap-1 border-b pb-3 last:border-b-0 last:pb-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium break-words">
                  {l.pipelineName} · {l.stageName}
                </span>
                <StatusBadge tone={STATE_TONE[l.state]}>
                  {oneOf(OPPORTUNITY_STATES, l.state) ? leadsT(`state.${l.state}`) : l.state}
                </StatusBadge>
              </div>
              <span className="text-text-muted text-sm">
                {l.ownerName === null
                  ? t('leads.noOwner')
                  : t('leads.owner', { name: l.ownerName })}{' '}
                · {formatDateTime(l.updatedAt)}
              </span>
              {l.unreviewedSizings.map(({ kind, why }) => (
                <p
                  key={kind}
                  className="border-warning bg-warning-soft rounded-lg border px-3 py-2 text-sm"
                >
                  {t('leads.unreviewedSizing', { kind: sizingT(`kind.${kind}`) })}{' '}
                  {sizingT(`result.nobodyToReview.${why}`)}
                </p>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                {l.tags.map((tag) => (
                  <span
                    key={tag.id}
                    className="border-border bg-surface-2 inline-flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2 text-xs"
                  >
                    {tag.name}
                    {view.canWorkLeads ? (
                      <button
                        type="button"
                        className="text-text-muted hover:text-text inline-flex size-5 items-center justify-center rounded-full"
                        aria-label={t('leads.removeTag', { name: tag.name })}
                        disabled={untag.pending}
                        onClick={() => {
                          untag.run(
                            { entityId: view.entityId, opportunityId: l.id, tagId: tag.id },
                            onChanged,
                          );
                        }}
                      >
                        <X aria-hidden className="size-3" />
                      </button>
                    ) : null}
                  </span>
                ))}
                {view.canWorkLeads ? (
                  <DialogButton
                    size="sm"
                    variant="ghost"
                    dialog={{ kind: 'tag', opportunityId: l.id }}
                  >
                    {t('leads.addTag')}
                  </DialogButton>
                ) : null}
                {view.canQuote ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link href={quoteBuilderHref(view.entityId, l.id)}>{t('leads.makeQuote')}</Link>
                  </Button>
                ) : null}
                <UnfoldButton
                  load={loadSizing}
                  shown={sizing?.id === l.id}
                  onShow={(part) => {
                    setSizing(part && { id: l.id, part });
                  }}
                  words={{ show: t('leads.sizeLead'), hide: t('leads.hideSizing') }}
                  controls={`account-sizing-${l.id}`}
                />
                <UnfoldButton
                  load={loadDetails}
                  shown={details?.id === l.id}
                  onShow={(part) => {
                    setDetails(part && { id: l.id, part });
                  }}
                  words={{ show: qualification('show'), hide: qualification('hide') }}
                  controls={`account-details-${l.id}`}
                />
              </div>
              <div id={`account-details-${l.id}`} hidden={details?.id !== l.id} className="pt-2">
                {details?.id === l.id ? (
                  <details.part
                    entityId={view.entityId}
                    opportunityId={l.id}
                    canWrite={view.canWorkLeads}
                  />
                ) : null}
              </div>
              <div id={`account-sizing-${l.id}`} hidden={sizing?.id !== l.id} className="pt-2">
                {sizing?.id === l.id ? (
                  <sizing.part
                    entityId={view.entityId}
                    opportunityId={l.id}
                    canWrite={view.canWorkLeads}
                    onSaved={onChanged}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The customer's quotes in this company, newest first, each opening its quote page. */
function Quotes({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const quotesT = useTranslations('quotes');
  return (
    <Section id="account-quotes" title={t('quotes.sectionTitle')}>
      {view.quotes.length === 0 ? (
        <p className="text-text-muted">{t('quotes.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {view.quotes.map((q) => (
            <li key={q.id} className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={quoteHref(q.entityId, q.id)}
                  className="text-accent-text font-medium tabular-nums hover:underline"
                >
                  {q.quoteNo}
                </Link>
                <StatusBadge tone={QUOTE_STATE_TONE[q.state]}>
                  {quotesT(`state.${q.state}`)}
                </StatusBadge>
              </div>
              <span className="text-text-muted text-sm tabular-nums">
                {t('quotes.summary', {
                  total: formatRupees(q.grandTotal),
                  date: formatDate(q.validUntil),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/**
 * The customer's orders in this company, newest first, each opening its order page; for a dealer
 * the caller may order for, a new order without a quote (`sales.order.create`).
 */
function Orders({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const ordersT = useTranslations('orders');
  // Whoever only sends the goods is given the orders without their totals.
  const rows: (OrderWithoutPricesRowDto & { grandTotal?: string })[] =
    view.ordersWithoutPrices ?? view.orders;
  return (
    <Section
      id="account-orders"
      title={t('orders.sectionTitle')}
      actions={
        view.canOrder ? (
          <Button asChild size="sm" variant="secondary">
            <Link href={dealerOrderHref(view.entityId, view.account.id)}>{t('orders.new')}</Link>
          </Button>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('orders.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((o) => (
            <li key={o.id} className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={orderHref(o.entityId, o.id)}
                  className="text-accent-text font-medium tabular-nums hover:underline"
                >
                  {o.soNo}
                </Link>
                <StatusBadge tone={o.creditHeld ? 'warning' : ORDER_STATE_TONE[o.state]}>
                  {o.creditHeld ? ordersT('heldForCredit') : ordersT(`state.${o.state}`)}
                </StatusBadge>
              </div>
              <span className="text-text-muted text-sm tabular-nums">
                {o.grandTotal === undefined
                  ? t('orders.madeOn', { date: formatDate(o.createdAt) })
                  : t('orders.summary', {
                      total: formatRupees(o.grandTotal),
                      date: formatDate(o.createdAt),
                    })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Tasks({ view, onChanged }: { view: Account360Dto; onChanged: () => void }) {
  const t = useTranslations('customers');
  const complete = useCommand(completeTask);
  const cancel = useCommand(cancelTask);
  // The task whose button was pressed, so only its button shows the wait.
  const [busy, setBusy] = useState<string | undefined>();
  const canAdd = view.canWorkLeads && view.leads.length > 0;
  return (
    <Section
      id="account-tasks"
      title={t('tasks.sectionTitle')}
      actions={
        canAdd ? (
          <DialogButton size="sm" variant="secondary" dialog={{ kind: 'task' }}>
            {t('tasks.add')}
          </DialogButton>
        ) : undefined
      }
    >
      <FailureMessage failure={complete.failure ?? cancel.failure} />
      {view.tasks.length === 0 ? (
        <EmptyState message={t('tasks.empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {view.tasks.map((task) => (
            <li key={task.id} className="flex min-w-0 flex-col gap-1">
              <span className="font-medium break-words">
                {oneOf(TASK_KINDS, task.kind) ? t(`tasks.kind.${task.kind}`) : task.kind}
                {task.title === null ? null : ` · ${task.title}`}
              </span>
              <span className="text-text-muted text-sm">
                {t('tasks.due', { when: formatDateTime(task.dueAt) })}
                {task.assigneeName === null
                  ? null
                  : ` · ${t('tasks.forPerson', { name: task.assigneeName })}`}
              </span>
              {task.routedReason === null ? null : (
                <span className="text-text-muted text-sm">
                  {t(`tasks.routed.${task.routedReason}`)}
                </span>
              )}
              {view.canWorkLeads ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    pending={complete.pending && busy === task.id}
                    onClick={() => {
                      setBusy(task.id);
                      complete.run({ entityId: view.entityId, taskId: task.id }, () => {
                        toast.success(t('tasks.doneToast'));
                        onChanged();
                      });
                    }}
                  >
                    {t('tasks.markDone')}
                  </Button>
                  <DialogButton size="sm" variant="secondary" dialog={{ kind: 'reschedule', task }}>
                    {t('tasks.reschedule')}
                  </DialogButton>
                  <Button
                    size="sm"
                    variant="ghost"
                    pending={cancel.pending && busy === task.id}
                    onClick={() => {
                      setBusy(task.id);
                      cancel.run({ entityId: view.entityId, taskId: task.id }, () => {
                        toast.success(t('tasks.cancelledToast'));
                        onChanged();
                      });
                    }}
                  >
                    {t('tasks.cancel')}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Timeline({ view }: { view: Account360Dto }) {
  const t = useTranslations('customers');
  const common = useTranslations('common');
  const [items, setItems] = useState(view.timeline.items);
  const [cursor, setCursor] = useState(view.timeline.nextCursor);
  const more = useQuery<TimelinePageDto>();

  function loadMore() {
    if (cursor === null) return;
    more.load(
      () => listTimeline({ entityId: view.entityId, accountId: view.account.id, cursor }),
      (page) => {
        setItems((all) => [...all, ...page.items]);
        setCursor(page.nextCursor);
      },
    );
  }

  return (
    <Section
      id="account-timeline"
      title={t('timeline.sectionTitle')}
      actions={
        view.canWorkLeads ? (
          <DialogButton size="sm" variant="secondary" dialog={{ kind: 'note' }}>
            {t('timeline.addNote')}
          </DialogButton>
        ) : undefined
      }
    >
      <FailureMessage failure={more.failure} />
      {items.length === 0 ? (
        <p className="text-text-muted">{t('timeline.empty')}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((item) => (
            <TimelineRow key={item.id} item={item} />
          ))}
        </ol>
      )}
      {cursor === null ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={loadMore}
        >
          {common('loadMore')}
        </Button>
      )}
    </Section>
  );
}
