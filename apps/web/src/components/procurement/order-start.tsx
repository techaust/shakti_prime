'use client';

import { Button, Field, Input } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { RadioField } from '@shakti/ui/radio-field';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ReactNode } from 'react';
import { listVendors } from '../../actions/procurement';
import { useLookWords } from './look-words';
import { useShown } from './use-shown';

/** The most vendors the search shows; more letters find the rest. */
const VENDORS_FOUND = 8;

/** A vendor as the search finds it. */
interface VendorRef {
  id: string;
  name: string;
}

/**
 * What a new order starts with: whose it is, for a person who writes them in several companies, and
 * its vendor, found by name. Each vendor supplies its own items, so another vendor takes the lines
 * with it, and that asks first.
 */
export function OrderStart({
  companies,
  companyId,
  onCompany,
  vendor,
  lines,
  onVendor,
  onAnotherVendor,
  wrongIn,
  refused,
  onShown,
}: {
  /** None where there is one company to write for. */
  companies: readonly { id: number; name: string }[] | undefined;
  companyId: number | undefined;
  onCompany: (companyId: number) => void;
  vendor: VendorRef | undefined;
  /** How many lines go with another vendor. */
  lines: number;
  onVendor: (vendor: VendorRef) => void;
  onAnotherVendor: () => void;
  wrongIn: (box: string) => ReactNode;
  /** Why the vendor was refused, if it was. */
  refused: ReactNode;
  /** Told once these stand, for the keyboard's place. */
  onShown: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const common = useTranslations('common');
  const words = useLookWords();
  const [text, setText] = useState('');
  const [asking, setAsking] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  useShown(onShown);
  return (
    <>
      {companies === undefined ? null : (
        <div id="order-company">
          <RadioField
            legend={t('company')}
            name="entityId"
            look="chips"
            value={companyId === undefined ? undefined : String(companyId)}
            onValueChange={(value) => {
              onCompany(Number(value));
            }}
            options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
            error={wrongIn('order-company')}
          />
        </div>
      )}
      {vendor === undefined ? (
        <Field
          id="order-vendor"
          label={t('vendor')}
          helper={t('vendorHelper')}
          error={wrongIn('order-vendor')}
        >
          <SuggestBox
            text={text}
            onTextChange={setText}
            find={async (typed) => {
              const answer = await listVendors({ q: typed, limit: VENDORS_FOUND });
              if (!answer.ok) throw new Error(answer.error);
              return answer.data.items;
            }}
            itemKey={(found) => found.id}
            item={(found) => (
              <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">{found.name}</span>
                <span className="text-text-muted">{found.city ?? ''}</span>
              </span>
            )}
            onChoose={(chosen) => {
              setText('');
              onVendor(chosen);
            }}
            words={{
              ...words,
              list: t('vendors'),
              nothing: t('noVendor'),
              found: (count) =>
                count === VENDORS_FOUND
                  ? t('vendorsMore', { count })
                  : t('vendorsFound', { count }),
            }}
          />
        </Field>
      ) : (
        <Field
          id="order-vendor"
          label={t('vendor')}
          error={refused}
          actions={
            <Button
              ref={change}
              id="order-change-vendor"
              variant="secondary"
              aria-label={t('vendorConfirm')}
              onClick={() => {
                if (lines === 0) onAnotherVendor();
                else setAsking(true);
              }}
            >
              {t('change')}
            </Button>
          }
        >
          <Input readOnly value={vendor.name} />
        </Field>
      )}
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('vendorTitle')}
        detail={t('vendorIntro', { count: lines })}
        confirmLabel={t('vendorConfirm')}
        keepLabel={t('vendorKeep')}
        failed={common('openFailed')}
        returnFocusTo={() => [change.current]}
        onConfirm={() => {
          setAsking(false);
          onAnotherVendor();
        }}
      />
    </>
  );
}
