'use client';

import type { ReferralPartnerCursor, ReferralPartnerRowDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  useFocusTargets,
  type ReturnFocusTo,
} from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { AddIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  createReferralPartner,
  listReferralPartners,
  setReferralPartner,
} from '../../actions/crm-settings';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { Page } from '../shell/page';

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
    <Page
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
        <PlainTable<ReferralPartnerRowDto>
          caption={t('partners')}
          rows={partners}
          rowKey={(p) => p.accountId}
          columns={[
            {
              id: 'name',
              header: t('partnerName'),
              primary: true,
              cell: (p) => <span className="font-medium">{p.name}</span>,
            },
            {
              id: 'code',
              header: t('partnerCode'),
              cell: (p) =>
                p.code === null ? (
                  <span className="text-text-muted">{t('codeNone')}</span>
                ) : (
                  <span className="font-mono">{p.code}</span>
                ),
            },
            {
              id: 'state',
              header: t('codeState'),
              cell: (p) =>
                p.code === null ? (
                  <StatusBadge tone="neutral">{t('codeMissing')}</StatusBadge>
                ) : (
                  <StatusBadge tone={p.isActive ? 'success' : 'neutral'}>
                    {p.isActive ? t('codeAccepted') : t('codeStopped')}
                  </StatusBadge>
                ),
            },
          ]}
          actions={{
            label: t('codeActions'),
            cell: (p) => (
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
            ),
          }}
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
    </Page>
  );
}

/** The partners' order on the page: by name, as the list is read. */
function byName(a: ReferralPartnerRowDto, b: ReferralPartnerRowDto): number {
  return a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId);
}

const PARTNER_FIELDS = ['entityId', 'name', 'phone', 'businessName', 'code'] as const;

/** A referral partner made as a customer with no lead. */
function AddPartnerDialog({
  companies,
  returnFocusTo,
  onAdded,
  onClose,
}: {
  companies: readonly { id: number; name: string }[];
  returnFocusTo: ReturnFocusTo;
  onAdded: (partner: ReferralPartnerRowDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('pipelineSettings');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(createReferralPartner, 'add-partner');
  const { fieldError, formFailure } = useFieldFailure(failure, PARTNER_FIELDS);
  const only = companies.length === 1 ? companies[0] : undefined;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const businessName = formText(data, 'businessName');
    const code = formText(data, 'code');
    run(
      {
        entityId: Number(only?.id ?? formText(data, 'entityId')),
        name: formText(data, 'name'),
        phone: formText(data, 'phone'),
        ...(businessName === '' ? {} : { businessName }),
        ...(code === '' ? {} : { code }),
      },
      (added) => {
        onAdded(added);
        toast.success(t('partnerAdded', { name: added.name }));
      },
    );
  }

  return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{t('partnerDialogTitle')}</DialogTitle>
              <DialogDescription>{t('partnerDialogIntro')}</DialogDescription>
            </DialogHeader>
            {only === undefined ? (
              <Field
                id="partner-company"
                label={t('partnerCompany')}
                error={fieldError('entityId')}
              >
                <Select name="entityId" defaultValue={String(companies[0]?.id ?? '')}>
                  {companies.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field
              id="partner-name"
              label={t('partnerName')}
              helper={t('partnerNameHelper')}
              error={fieldError('name')}
            >
              <Input name="name" required minLength={2} maxLength={120} autoComplete="off" />
            </Field>
            <Field id="partner-phone" label={t('partnerPhone')} error={fieldError('phone')}>
              <Input
                name="phone"
                type="tel"
                inputMode="tel"
                required
                maxLength={20}
                autoComplete="off"
              />
            </Field>
            <Field
              id="partner-business"
              label={t('partnerBusiness')}
              helper={t('partnerBusinessHelper')}
              error={fieldError('businessName')}
            >
              <Input name="businessName" maxLength={120} autoComplete="off" />
            </Field>
            <Field
              id="partner-code"
              label={t('partnerCode')}
              helper={t('partnerCodeHelper')}
              error={fieldError('code')}
            >
              <Input
                name="code"
                minLength={4}
                maxLength={12}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </Field>
            <FailureMessage failure={formFailure} />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
              >
                {common('cancel')}
              </Button>
              <Button type="submit" pending={pending}>
                {t('savePartner')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
  );
}

/** Gives a partner its code, changes it, or stops it being accepted on new leads. */
function CodeDialog({
  partner,
  closeLabel,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  partner: ReferralPartnerRowDto;
  closeLabel: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (partner: ReferralPartnerRowDto) => void;
}) {
  const t = useTranslations('pipelineSettings');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setReferralPartner);
  const { fieldError, formFailure } = useFieldFailure(failure, ['code']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    run(
      {
        accountId: partner.accountId,
        code: formText(data, 'code'),
        isActive: data.get('isActive') === 'yes',
      },
      (saved) => {
        onSaved({ ...partner, code: saved.code, isActive: saved.isActive });
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('codeDialogTitle')}</DialogTitle>
            <DialogDescription>{t('codeDialogIntro', { name: partner.name })}</DialogDescription>
          </DialogHeader>
          <Field
            id={`${partner.accountId}-code`}
            label={t('codeLabel')}
            helper={t('codeHelper')}
            error={fieldError('code')}
          >
            <Input
              name="code"
              defaultValue={partner.code ?? ''}
              required
              minLength={4}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </Field>
          <CheckField
            name="isActive"
            value="yes"
            defaultChecked={partner.code === null || partner.isActive}
            label={t('codeActive')}
          />
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('saveCode')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

