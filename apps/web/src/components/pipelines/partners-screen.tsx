'use client';

import type { ReferralPartnerCursor, ReferralPartnerRowDto } from '@shakti/contracts';
import { Button, EmptyState, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { listReferralPartners } from '../../actions/crm-settings';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';
import { PartnersTable } from './partners-table';

/** The dialogs, fetched when one is first opened. */
const AddPartnerDialog = dynamic(
  () => import('./partner-dialogs').then((m) => m.AddPartnerDialog),
  {
    loading: () => null,
  },
);
const CodeDialog = dynamic(() => import('./partner-dialogs').then((m) => m.CodeDialog), {
  loading: () => null,
});

/** The Add button's key among the places the focus returns to; a partner's is its own id. */
const ADD = 'add';

/**
 * Referral partners (CRM-09, workshop CRM-5): each referral-partner customer with its code, given or
 * changed in a dialog (`crm.referral_partner.set`), a page of partners at a time; and a partner
 * added with no lead (`crm.referral_partner.create`, the owner's decision of 05-10-2026).
 */
export function PartnersScreen({
  companies,
  initial,
  initialCursor,
  mayAdd,
  tabs,
}: {
  /** The companies in view; a partner is added to one of them. */
  companies: readonly { id: number; name: string }[];
  initial: ReferralPartnerRowDto[];
  initialCursor: ReferralPartnerCursor | null;
  /** Whether the person may add a customer, which a partner is. */
  mayAdd: boolean;
  tabs: ReactNode;
}) {
  const t = useTranslations('pipelineSettings');
  const common = useTranslations('common');
  const [partners, setPartners] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [open, setOpen] = useState<ReferralPartnerRowDto | 'add'>();
  const buttons = useFocusTargets<string>();
  const more = useQuery<{
    partners: ReferralPartnerRowDto[];
    nextCursor: ReferralPartnerCursor | null;
  }>();
  const close = () => {
    setOpen(undefined);
  };
  const addButton = (
    <Button
      ref={buttons.ref(ADD)}
      onClick={() => {
        setOpen('add');
      }}
    >
      <AddIcon aria-hidden />
      {t('addPartner')}
    </Button>
  );

  function loadMore() {
    more.load(
      () => listReferralPartners({ cursor }),
      (page) => {
        // A partner already shown (added here) is not shown twice.
        setPartners((all) => {
          const shown = new Set(all.map((p) => p.accountId));
          return [...all, ...page.partners.filter((p) => !shown.has(p.accountId))];
        });
        setCursor(page.nextCursor);
      },
    );
  }

  return (
    <PageLayout
      title={t('referrals')}
      description={t('referralsIntro')}
      width="detail"
      primary={mayAdd && partners.length > 0 ? addButton : null}
      tabs={tabs}
    >
      {partners.length === 0 ? (
        <EmptyState
          title={t('partnersNone')}
          message={t('partnersEmpty')}
          action={mayAdd ? addButton : null}
        />
      ) : (
        <PartnersTable
          partners={partners}
          button={(p) => (
            <Button
              ref={buttons.ref(p.accountId)}
              variant="secondary"
              size="sm"
              aria-label={t('setCodeLabel', { name: p.name })}
              onClick={() => {
                setOpen(p);
              }}
            >
              {t('setCode')}
            </Button>
          )}
        />
      )}
      {cursor === null ? null : (
        <div>
          <Button variant="secondary" pending={more.pending} onClick={loadMore}>
            {t('morePartners')}
          </Button>
        </div>
      )}
      <FailureMessage failure={more.failure} />
      {open === 'add' ? (
        <AddPartnerDialog
          companies={companies}
          returnFocusTo={() => [buttons.get(ADD)]}
          onClose={close}
          onAdded={(added) => {
            // The list is read a page at a time by name: a new partner joins it in its place when
            // that place is among the rows loaded; one that sorts later comes with its page.
            setPartners((all) => {
              const last = all.at(-1);
              if (cursor !== null && last !== undefined && byName(added, last) > 0) return all;
              return [...all, added].sort(byName);
            });
            close();
          }}
        />
      ) : open === undefined ? null : (
        <CodeDialog
          partner={open}
          closeLabel={common('close')}
          returnFocusTo={() => [buttons.get(open.accountId)]}
          onClose={close}
          onSaved={(saved) => {
            setPartners((all) => all.map((p) => (p.accountId === saved.accountId ? saved : p)));
            close();
            toast.success(t('codeSaved', { name: saved.name }));
          }}
        />
      )}
    </PageLayout>
  );
}

/** The partners' order on the page: by name, as the list is read. */
function byName(a: ReferralPartnerRowDto, b: ReferralPartnerRowDto): number {
  return a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId);
}
