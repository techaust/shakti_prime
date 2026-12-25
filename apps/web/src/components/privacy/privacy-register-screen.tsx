'use client';

import type {
  PrivacyContactDto,
  PrivacyRequestPageDto,
  PrivacyRequestRowDto,
  PrivacyRequestView,
} from '@shakti/contracts';
import { Button, DataGrid, EmptyState, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { listPrivacyRequests } from '../../actions/privacy';
import { formatCount, formatDate, formatPhone } from '../../screens/format';
import {
  PRIVACY_STATE_TONE,
  PRIVACY_WAITS_TONE,
  privacyCaseHref,
  privacyIncidentsHref,
  privacyListHref,
} from '../../screens/privacy';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { usePrivacyText } from './use-privacy-text';

// The dialogs load on first use, so the register ships only what it shows.
const LogCaseDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.LogCaseDialog));
const ContactDialog = dynamic(() => import('./privacy-dialogs').then((m) => m.ContactDialog));

const PAGE_SIZE = 50;

/** A company or view to show, marked when it is the one shown, as the menu marks its screen. */
const CHIP =
  'text-text-muted hover:bg-highlight hover:text-text aria-[current=page]:bg-highlight aria-[current=page]:text-text rounded-md px-3 py-1.5 font-medium';

/**
 * `/admin/privacy` (DP1): a company's privacy cases, the open ones by the day each is due or every
 * case, each opening its page; the company's grievance contact, with a notice while the client
 * has not given it; and, for the Executive, logging a case and setting the contact.
 */
export function PrivacyRegisterScreen({
  initial,
  entityId,
  view,
  companies,
  contact,
  canWrite,
}: {
  initial: PrivacyRequestPageDto;
  entityId: number;
  view: PrivacyRequestView;
  companies: Record<number, string>;
  contact: PrivacyContactDto | null;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy');
  const common = useTranslations('common');
  const text = usePrivacyText();
  const router = useRouter();
  const [rows, setRows] = useState(initial.items);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const { load, pending, failure } = useQuery<PrivacyRequestPageDto>();
  const [open, setOpen] = useState<'log' | 'contact' | undefined>();
  const logButton = useRef<HTMLButtonElement>(null);
  const contactButton = useRef<HTMLButtonElement>(null);
  const company = companies[entityId] ?? '';

  const columns: DataGridColumn<PrivacyRequestRowDto>[] = [
    {
      id: 'case',
      header: t('columns.case'),
      primary: true,
      cell: (r) => (
        <span className="flex flex-col">
          <Link href={privacyCaseHref(entityId, r.id)} className="text-accent-text hover:underline">
            {text.kind(r.kind)}
          </Link>
          <span className="text-text-muted text-xs">
            {t('receivedOn', { date: formatDate(r.receivedOn) })}
          </span>
        </span>
      ),
    },
    {
      id: 'person',
      header: t('columns.person'),
      cell: (r) => (
        <span className="flex flex-col">
          <span>{personName(r.subject.name)}</span>
          <span className="text-text-muted text-xs">{text.subject(r.subject.kind)}</span>
        </span>
      ),
    },
    {
      id: 'due',
      header: t('columns.due'),
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          {formatDate(r.dueOn)}
          {r.overdue ? <StatusBadge tone="danger">{t('overdue')}</StatusBadge> : null}
          {r.waits === null ? null : (
            <StatusBadge tone={PRIVACY_WAITS_TONE[r.waits]}>{t(`waits.${r.waits}`)}</StatusBadge>
          )}
        </span>
      ),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) => (
        <StatusBadge tone={PRIVACY_STATE_TONE[r.state]}>{text.state(r.state)}</StatusBadge>
      ),
    },
  ];

  function personName(name: string | null): string {
    if (name === null) return t('personHidden');
    return name === '' ? t('personErased') : name;
  }

  const ids = Object.keys(companies).map(Number);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {ids.length > 1 ? (
        <nav aria-label={t('companiesLabel')} className="flex flex-wrap gap-2 text-sm">
          {ids.map((id) => (
            <Link
              key={id}
              href={privacyListHref(id, view)}
              aria-current={id === entityId ? 'page' : undefined}
              className={CHIP}
            >
              {companies[id]}
            </Link>
          ))}
        </nav>
      ) : null}
      <section
        aria-labelledby="privacy-contact"
        className="border-border flex flex-col gap-2 rounded-lg border p-4"
      >
        <h2 id="privacy-contact" className="font-semibold">
          {t('contact.title')}
        </h2>
        {contact === null ? (
          <p role="status" className="text-warning text-sm">
            {t('contact.missing', { company })}
          </p>
        ) : (
          <p className="text-sm">
            {t('contact.shown', {
              name: contact.name,
              email: contact.email,
              phone: formatPhone(contact.phone),
            })}
          </p>
        )}
        {canWrite ? (
          <Button
            ref={contactButton}
            variant="secondary"
            className="self-start"
            onClick={() => {
              setOpen('contact');
            }}
          >
            {contact === null ? t('contact.addOfficer') : t('contact.editOfficer')}
          </Button>
        ) : null}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label={t('viewsLabel')} className="flex flex-wrap gap-2 text-sm">
          <Link
            href={privacyListHref(entityId, 'open')}
            aria-current={view === 'open' ? 'page' : undefined}
            className={CHIP}
          >
            {t('views.open', {
              count: initial.counts.open,
              shown: formatCount(initial.counts.open),
            })}
          </Link>
          <Link
            href={privacyListHref(entityId, 'all')}
            aria-current={view === 'all' ? 'page' : undefined}
            className={CHIP}
          >
            {t('views.all', { count: initial.counts.all, shown: formatCount(initial.counts.all) })}
          </Link>
          <Link href={privacyIncidentsHref(entityId)} className={CHIP}>
            {t('incidentsLink')}
          </Link>
        </nav>
        {canWrite ? (
          <Button
            ref={logButton}
            onClick={() => {
              setOpen('log');
            }}
          >
            {t('logCase')}
          </Button>
        ) : null}
      </div>
      <FailureMessage failure={failure} />
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={pending && rows.length === 0}
        empty={<EmptyState message={view === 'open' ? t('emptyOpen') : t('empty')} />}
        loadMore={
          nextCursor === null
            ? undefined
            : {
                label: common('loadMore'),
                onLoadMore: () => {
                  load(
                    () =>
                      listPrivacyRequests({
                        entityId,
                        view,
                        limit: PAGE_SIZE,
                        cursor: nextCursor,
                      }),
                    (page) => {
                      setRows((all) => [...all, ...page.items]);
                      setNextCursor(page.nextCursor);
                    },
                  );
                },
                pending,
              }
        }
      />
      {open === 'log' ? (
        <LogCaseDialog
          entityId={entityId}
          returnFocusTo={() => [logButton.current]}
          onClose={() => {
            setOpen(undefined);
          }}
          onLogged={(id) => {
            setOpen(undefined);
            router.push(privacyCaseHref(entityId, id));
          }}
        />
      ) : null}
      {open === 'contact' ? (
        <ContactDialog
          entityId={entityId}
          company={company}
          contact={contact}
          returnFocusTo={() => [contactButton.current]}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={() => {
            setOpen(undefined);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
