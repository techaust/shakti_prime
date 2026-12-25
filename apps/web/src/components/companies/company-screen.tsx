'use client';

import type { CompanyPaperDetail, EntityDto, FileDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { ChangeIcon, PrintIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { CompanyNumbers } from '../../actions/org';
import { formatCompanyPhone } from '../../print/company-phone';
import { addressLine } from '../../screens/companies';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';
import { PageMore } from '../shell/page-more';
import type { BrandingPurpose, UploadLimitView } from './branding-dialog';
import { PapersBadge } from './companies-table';
import { CompanyNumbersSection } from './company-numbers';
import { onDemand } from './on-demand';

/** Each fetched when it is first opened, rather than with the page. */
const BrandingDialog = onDemand(
  () => import('./branding-dialog').then((m) => m.BrandingDialog),
  (props) => {
    props.onClose();
  },
);
const BankDialog = onDemand(
  () => import('./bank-dialog').then((m) => m.BankDialog),
  (props) => {
    props.onClose();
  },
);
const ProofDialog = onDemand(
  () => import('./proof-dialog').then((m) => m.ProofDialog),
  (props) => {
    props.onClose();
  },
);
const ChannelsDialog = onDemand(
  () => import('./channels-dialog').then((m) => m.ChannelsDialog),
  (props) => {
    props.onClose();
  },
);

type Opened = 'branding' | 'bank' | 'proof' | 'numbers';

/**
 * Settings › Companies, one company: what is missing from its papers first, then what they print,
 * how customers pay it and the numbers it calls from. Each part is changed from the header.
 */
export function CompanyScreen({
  company,
  missing,
  branding,
  brandingFailure,
  limits,
  numbers,
  numbersFailure,
}: {
  company: EntityDto;
  missing: readonly CompanyPaperDetail[];
  /** The company's logo and letterhead in use. */
  branding: Record<BrandingPurpose, FileDto | undefined>;
  brandingFailure: CommandFailure | undefined;
  limits: Record<BrandingPurpose, UploadLimitView>;
  numbers: CompanyNumbers | undefined;
  numbersFailure: CommandFailure | undefined;
}) {
  const t = useTranslations('companies');
  const common = useTranslations('common');
  const router = useRouter();
  const [opened, setOpened] = useState<Opened | undefined>();
  const page = `/settings/companies/${String(company.id)}` as const;

  // What opened a dialog holds the focus again after it; the menu's item has gone by then, so it is
  // the menu's button.
  const more = useRef<HTMLSpanElement>(null);
  const proof = useRef<HTMLButtonElement>(null);
  const addBank = useRef<HTMLButtonElement>(null);
  const [byBand, setByBand] = useState(false);
  const returnFocusTo = () => [
    byBand ? addBank.current : undefined,
    opened === 'proof' ? proof.current : undefined,
    more.current?.querySelector('button'),
  ];
  const close = () => {
    setOpened(undefined);
    setByBand(false);
  };
  const open = (what: Opened) => () => {
    setOpened(what);
  };

  const lacks = (detail: CompanyPaperDetail) => missing.includes(detail);
  const absent = <span className="text-danger">{t('missingValue')}</span>;
  const notAdded = t('notAdded');
  const added = (file: FileDto | undefined) =>
    file === undefined ? notAdded : t('addedOn', { date: formatDate(file.createdAt) });
  const names = new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
    missing.map((detail) => t(`band.names.${detail}`)),
  );
  const addWords = t('band.add', { count: missing.length });
  const first = missing[0];

  return (
    <PageLayout
      title={company.legalName}
      back={{ href: '/settings/companies', label: t('backTo') }}
      badge={<PapersBadge missing={missing} />}
      width="detail"
      primary={
        <Button asChild>
          <Link href={`${page}?edit=details`}>
            <ChangeIcon aria-hidden />
            {t('edit')}
          </Link>
        </Button>
      }
      secondary={
        <Button ref={proof} variant="secondary" onClick={open('proof')}>
          <PrintIcon aria-hidden />
          {t('proof')}
        </Button>
      }
      more={
        <span ref={more} className="contents">
          <PageMore
            label={t('more', { name: company.legalName })}
            items={[
              { id: 'branding', label: t('branding'), onSelect: open('branding') },
              { id: 'bank', label: t('bank'), onSelect: open('bank') },
              { id: 'numbers', label: t('numbers'), onSelect: open('numbers') },
            ]}
          />
        </span>
      }
    >
      {first === undefined ? null : (
        <WaitBand
          tone="you"
          title={t('band.title', { details: names })}
          detail={t('band.detail', { bank: lacks('bank') ? 'yes' : 'no' })}
          action={
            first === 'bank' ? (
              <Button
                ref={addBank}
                variant="secondary"
                size="sm"
                onClick={() => {
                  setByBand(true);
                  setOpened('bank');
                }}
              >
                {addWords}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" asChild>
                <Link href={`${page}?edit=${first}`}>{addWords}</Link>
              </Button>
            )
          }
        />
      )}
      <div className="grid gap-x-10 gap-y-7 lg:grid-cols-2">
        <Section title={t('onEveryPaper')}>
          <Facts
            items={[
              { id: 'legal', label: t('registeredName'), value: company.legalName },
              { id: 'brand', label: t('brandName'), value: company.brandName },
              { id: 'gstin', label: t('gstin'), value: company.gstin ?? absent, numeric: true },
              { id: 'state', label: t('stateCode'), value: company.stateCode, numeric: true },
              {
                id: 'address',
                label: t('addressHeading'),
                value: lacks('address') ? absent : addressLine(company),
              },
              {
                id: 'phone',
                label: t('phone'),
                value: company.phone === null ? notAdded : formatCompanyPhone(company.phone),
                numeric: true,
              },
              { id: 'email', label: t('email'), value: company.email ?? notAdded },
              { id: 'website', label: t('website'), value: company.website ?? notAdded },
              ...(brandingFailure === undefined
                ? [
                    { id: 'logo', label: t('logo'), value: added(branding.entity_logo) },
                    { id: 'letterhead', label: t('letterhead'), value: added(branding.letterhead) },
                  ]
                : []),
            ]}
          />
          <FailureMessage failure={brandingFailure} />
        </Section>
        <div className="flex min-w-0 flex-col gap-7">
          <Section title={t('payments')}>
            <Facts
              items={[
                {
                  id: 'bank',
                  label: t('bank'),
                  value: company.bankDetailsSet ? t('bankSet') : absent,
                },
                { id: 'upi', label: t('upiId'), value: company.upiId ?? notAdded },
              ]}
            />
          </Section>
          <CompanyNumbersSection entityId={company.id} numbers={numbers} failure={numbersFailure} />
        </div>
      </div>
      {opened === 'branding' ? (
        <BrandingDialog
          company={company}
          current={branding}
          limits={limits}
          closeLabel={common('close')}
          returnFocusTo={returnFocusTo}
          onUploaded={() => {
            router.refresh();
          }}
          onClose={close}
        />
      ) : null}
      {opened === 'bank' ? (
        <BankDialog
          company={company}
          returnFocusTo={returnFocusTo}
          onSaved={(saved) => {
            close();
            toast.success(t('bankDone', { name: saved.legalName }));
            router.refresh();
          }}
          onClose={close}
        />
      ) : null}
      {opened === 'numbers' ? (
        <ChannelsDialog
          company={company}
          numbers={numbers}
          failure={numbersFailure}
          returnFocusTo={returnFocusTo}
          onClose={close}
        />
      ) : null}
      {opened === 'proof' ? (
        <ProofDialog
          company={company}
          closeLabel={common('close')}
          returnFocusTo={returnFocusTo}
          onClose={close}
        />
      ) : null}
    </PageLayout>
  );
}
