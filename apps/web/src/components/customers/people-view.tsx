'use client';

import type {
  AccountDuplicatesDto,
  CustomerContactDto,
  CustomerHeaderDto,
  CustomerPeopleDto,
} from '@shakti/contracts';
import { Avatar, Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { AddIcon, CallIcon, CloseIcon, DoneIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { untagLead } from '../../actions/crm';
import { openFile } from '../../actions/files';
import { CONSENT_CHANNELS, CONSENT_PURPOSES } from '../../screens/contract-values';
import { customerHref, mapHref } from '../../screens/customers';
import { formatDate, formatPhone } from '../../screens/format';
import { leadPageHref } from '../../screens/lead-page';
import { oneOf } from '../../screens/words';
import { JoinedRecords } from '../duplicates/joined-records';
import { FailureMessage, useFailureSentence } from '../screens/failure';
import { settle } from '../screens/settle';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useCustomerAsk } from './customer-screen';

const ROW =
  'border-border flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b py-3 last:border-b-0';

/**
 * People and places of a customer (docs/runs/phase7/vs-customers.md, point 13): the people with
 * their numbers and Add a person, the places with a way to the map, what was agreed to, and the
 * details with the tags. A call is made from the lead it is logged on; whoever logs none keeps the
 * number as a link, where it may be called at all.
 */
export function PeopleView({
  header,
  view,
  companies,
  logsCalls,
  joined,
}: {
  header: CustomerHeaderDto;
  view: CustomerPeopleDto;
  companies: Readonly<Record<number, string>>;
  /** The reader logs calls, so a number is called from its lead alone. */
  logsCalls: boolean;
  /** The records joined with this one, for whoever may undo it. */
  joined: AccountDuplicatesDto | undefined;
}) {
  const t = useTranslations('customerPage.people');
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {header.canEdit ? null : (
        <p className="text-text-muted">
          {t('readOnly')}
        </p>
      )}
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-8">
          <People header={header} view={view} logsCalls={logsCalls} />
          <Agreed canEdit={header.canEdit} view={view} />
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Places canEdit={header.canEdit} view={view} />
          <Details header={header} view={view} companies={companies} />
          {joined === undefined || joined.merges.length === 0 ? null : (
            <Section title={t('joined')}>
              <JoinedRecords initial={joined} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

function People({
  header,
  view,
  logsCalls,
}: {
  header: CustomerHeaderDto;
  view: CustomerPeopleDto;
  logsCalls: boolean;
}) {
  const t = useTranslations('customerPage.people');
  const { ask } = useCustomerAsk();
  return (
    <Section title={t('title')}>
      {view.contacts.length === 0 ? <p className="text-text-muted">{t('nobody')}</p> : null}
      <ul className="empty:hidden">
        {view.contacts.map((contact) => (
          <Person
            key={contact.id}
            contact={contact}
            header={header}
            optedOut={view.callOptOut}
            logsCalls={logsCalls}
          />
        ))}
      </ul>
      {header.canEdit ? (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={(event) => {
            ask({ kind: 'newContact' }, event.currentTarget);
          }}
        >
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      ) : null}
    </Section>
  );
}

function Person({
  contact,
  header,
  optedOut,
  logsCalls,
}: {
  contact: CustomerContactDto;
  header: CustomerHeaderDto;
  optedOut: boolean;
  logsCalls: boolean;
}) {
  const t = useTranslations('customerPage.people');
  const page = useTranslations('customerPage');
  const words = useTranslations('customers.contacts');
  const leads = useTranslations('leads.language');
  const list = useTranslations('leadsList');
  const { ask } = useCustomerAsk();
  const { callLeadId, callBlock, entityId } = header;
  return (
    <li className={ROW}>
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
        <Avatar name={contact.name} />
        <div className="min-w-0">
          <p className="font-medium break-words">{contact.name}</p>
          <p className="text-text-muted text-body-dense break-words">
            {t('speaks', {
              role: words(`role.${contact.role}`),
              language: leads(contact.preferredLanguage),
            })}
            {contact.email === null ? null : `, ${contact.email}`}
          </p>
          <ul>
            {contact.phones.map((phone) => {
              const stopped = phone.isDnd || optedOut;
              const number = formatPhone(phone.e164);
              return (
                <li key={phone.id} className="text-body-dense flex flex-wrap items-center gap-x-2">
                  {stopped || logsCalls ? (
                    // A number on the do-not-disturb list, or of a customer who asked for no calls,
                    // is shown and never offered (CRM-10, `app.call_opt_out()`); a caller's calls
                    // go through the lead, which checks the hours and what was agreed.
                    <span className="tabular-nums">{number}</span>
                  ) : (
                    <a
                      href={`tel:${phone.e164}`}
                      className="text-accent-text max-md:min-h-control-phone inline-flex items-center tabular-nums underline-offset-4 hover:underline"
                    >
                      {number}
                    </a>
                  )}
                  {phone.isPrimary && contact.phones.length > 1 ? (
                    <span className="text-text-muted">{words('main')}</span>
                  ) : null}
                  {phone.isWhatsapp ? (
                    <span className="text-text-muted">{words('whatsapp')}</span>
                  ) : null}
                  {phone.isDnd ? (
                    <span className="text-warning">{words('dnd')}</span>
                  ) : optedOut ? (
                    <span className="text-warning">{words('noCalls')}</span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <span className="flex gap-2">
        {/* The call of a lead goes to the owner's main number. */}
        {contact.role === 'owner' && callLeadId !== null && callBlock === null ? (
          <Button asChild size="sm" variant="secondary">
            <Link
              href={leadPageHref(entityId, callLeadId)}
              aria-label={list('callName', { name: contact.name })}
            >
              <CallIcon aria-hidden />
              {page('call')}
            </Link>
          </Button>
        ) : null}
        {header.canEdit ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('edit', { name: contact.name })}
            onClick={(event) => {
              ask({ kind: 'contact', contactId: contact.id }, event.currentTarget);
            }}
          >
            {t('change')}
          </Button>
        ) : null}
      </span>
    </li>
  );
}

function Places({ canEdit, view }: { canEdit: boolean; view: CustomerPeopleDto }) {
  const t = useTranslations('customerPage.people');
  const open = useTranslations('customerPage.open');
  const words = useTranslations('customers.sites');
  const kinds = useTranslations('leads.siteType');
  const { ask } = useCustomerAsk();
  return (
    <Section title={t('places')}>
      {view.sites.length === 0 ? (
        <p className="text-text-muted">{t('noPlaces')}</p>
      ) : (
        <ul>
          {view.sites.map((site) => {
            const map = mapHref(site);
            const kind = kinds(site.type);
            return (
              <li key={site.id} className={ROW}>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-medium">{kind}</p>
                  <p className="text-text-muted text-body-dense break-words">
                    {[site.address, site.village, site.tehsil, site.district, site.pin]
                      .filter((part) => part !== null && part !== '')
                      .join(', ')}
                  </p>
                  {site.pinNeedsReview ? (
                    <p className="text-warning text-body-dense">{words('pinNeedsReview')}</p>
                  ) : null}
                </div>
                <span className="flex items-center gap-2">
                  {map === undefined ? null : (
                    <a
                      href={map}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={open('mapOf', { name: kind })}
                      className="text-accent-text max-md:min-h-control-phone inline-flex items-center font-medium underline-offset-4 hover:underline"
                    >
                      {open('map')}
                    </a>
                  )}
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('editPlace', { name: kind })}
                      onClick={(event) => {
                        ask({ kind: 'site', siteId: site.id }, event.currentTarget);
                      }}
                    >
                      {t('change')}
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {canEdit ? (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={(event) => {
            ask({ kind: 'site' }, event.currentTarget);
          }}
        >
          <AddIcon aria-hidden />
          {t('addPlace')}
        </Button>
      ) : null}
    </Section>
  );
}

function Agreed({ canEdit, view }: { canEdit: boolean; view: CustomerPeopleDto }) {
  const t = useTranslations('customerPage.people');
  const words = useTranslations('customers.consent');
  const { ask } = useCustomerAsk();
  const names = new Map(view.contacts.map((contact) => [contact.id, contact.name]));
  return (
    <Section title={t('agreed')}>
      {view.consents.length === 0 ? (
        <p className="text-text-muted">{t('agreedNothing')}</p>
      ) : (
        <ul>
          {view.consents.map((consent) => {
            const what = [
              oneOf(CONSENT_CHANNELS, consent.channel) ? words(`channel.${consent.channel}`) : '',
              oneOf(CONSENT_PURPOSES, consent.purpose) ? words(`purpose.${consent.purpose}`) : '',
            ]
              .filter((part) => part !== '')
              .join(', ');
            const ended = consent.withdrawnAt;
            return (
              <li key={consent.id} className={ROW}>
                <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
                  {ended === null ? (
                    <DoneIcon aria-hidden className="text-success mt-0.5 size-4 shrink-0" />
                  ) : (
                    <CloseIcon aria-hidden className="text-text-muted mt-0.5 size-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className={ended === null ? 'font-medium' : 'text-text-muted'}>{what}</p>
                    <p className="text-text-muted text-body-dense">
                      {[
                        names.get(consent.contactId),
                        words(`source.${consent.source}`),
                        formatDate(consent.givenAt),
                      ]
                        .filter((part) => part !== undefined)
                        .join(', ')}
                    </p>
                    {ended === null ? null : (
                      <p className="text-text-muted text-body-dense">
                        {t('ended', { when: formatDate(ended) })}
                      </p>
                    )}
                    {consent.evidenceFileId !== null ? (
                      <ProofLink fileId={consent.evidenceFileId} />
                    ) : consent.hasEvidence ? (
                      <p className="text-text-muted text-body-dense">{words('proofKept')}</p>
                    ) : null}
                  </div>
                </div>
                {ended === null && canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('endName', { name: what })}
                    onClick={(event) => {
                      ask({ kind: 'withdraw', consentId: consent.id }, event.currentTarget);
                    }}
                  >
                    {t('end')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit ? (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={(event) => {
            ask({ kind: 'consent' }, event.currentTarget);
          }}
        >
          <AddIcon aria-hidden />
          {t('record')}
        </Button>
      ) : null}
    </Section>
  );
}

function Details({
  header,
  view,
  companies,
}: {
  header: CustomerHeaderDto;
  view: CustomerPeopleDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('customerPage.people');
  const kinds = useTranslations('leads.accountType');
  const common = useTranslations('customers');
  const { details } = view;
  const missing = <span className="text-text-muted">{common('notRecorded')}</span>;
  // A company without a tag, and a customer without one, are asked nothing about them (C8).
  const tags = view.tagged.length > 0 || view.tags.length > 0 || header.canManageTags;
  return (
    <Section title={t('details')}>
      <Facts
        items={[
          { id: 'kind', label: t('kind'), value: kinds(header.type) },
          { id: 'company', label: t('company'), value: companies[header.entityId] ?? '' },
          ...(header.otherEntityIds.length === 0
            ? []
            : [
                {
                  id: 'also',
                  label: t('alsoWith'),
                  value: (
                    <span className="flex flex-wrap justify-end gap-x-3">
                      {header.otherEntityIds.map((id) => (
                        <Link
                          key={id}
                          href={customerHref(header.accountId, id, 'people')}
                          className="text-accent-text underline-offset-4 hover:underline"
                        >
                          {companies[id] ?? String(id)}
                        </Link>
                      ))}
                    </span>
                  ),
                },
              ]),
          // Whoever does not read the price lists is not told a name there is.
          ...(details.tierId !== null && details.tierName === null
            ? []
            : [{ id: 'tier', label: t('tier'), value: details.tierName ?? t('tierNone') }]),
          { id: 'gst', label: t('gst'), value: details.gstin ?? missing, numeric: true },
          {
            id: 'state',
            label: t('state'),
            value: details.billingStateCode ?? missing,
            numeric: true,
          },
        ]}
      />
      {tags && header.readsLeads ? <Tags header={header} view={view} /> : null}
    </Section>
  );
}

/** The tags of the customer's leads; taking one off asks first. */
function Tags({ header, view }: { header: CustomerHeaderDto; view: CustomerPeopleDto }) {
  const t = useTranslations('customerPage.people');
  const common = useTranslations('common');
  const { ask, changed } = useCustomerAsk();
  const untag = useCommand(untagLead);
  const error = useFailureSentence(untag.failure);
  const [taking, setTaking] = useState<{ lead: string; work: string; tag: string; name: string }>();
  const lead = header.callLeadId ?? view.tagged[0]?.id;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-text-muted mr-auto">{t('tags')}</span>
      {view.tagged.length === 0 ? <span className="font-medium">{t('noTags')}</span> : null}
      {view.tagged.flatMap((one) =>
        one.tags.map((tag) => (
          <span
            key={`${one.id}:${tag.id}`}
            className="border-border bg-surface-2 inline-flex items-center gap-1 rounded-md border pl-2"
          >
            {tag.name}
            {header.canWorkLeads ? (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('removeTag', { name: tag.name })}
                onClick={() => {
                  setTaking({ lead: one.id, work: one.pipelineName, tag: tag.id, name: tag.name });
                }}
              >
                <CloseIcon aria-hidden />
              </Button>
            ) : null}
          </span>
        )),
      )}
      {header.canWorkLeads &&
      lead !== undefined &&
      (view.tags.length > 0 || header.canManageTags) ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={(event) => {
            ask({ kind: 'tag', opportunityId: lead }, event.currentTarget);
          }}
        >
          {t('addTag')}
        </Button>
      ) : null}
      <Question
        open={taking !== undefined}
        onOpenChange={(is) => {
          if (!is) setTaking(undefined);
        }}
        title={t('askTag', { name: taking?.name ?? '' })}
        detail={t('askTagDetail', { lead: taking?.work ?? '' })}
        confirmLabel={t('confirmTag')}
        keepLabel={t('keepTag')}
        pending={untag.pending}
        error={error}
        onConfirm={() => {
          if (taking === undefined) return;
          untag.run(
            { entityId: header.entityId, opportunityId: taking.lead, tagId: taking.tag },
            () => {
              setTaking(undefined);
              changed();
            },
          );
        }}
        failed={common('openFailed')}
      />
    </div>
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
