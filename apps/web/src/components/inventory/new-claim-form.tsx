'use client';

import type { CustomerProductsDto } from '@shakti/contracts';
import { Button, Field, Textarea, toast } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { listCustomers } from '../../actions/crm';
import { listCustomerProducts } from '../../actions/return-work';
import { raiseWarrantyClaim } from '../../actions/warranty';
import { CLAIMS_PATH, warrantyClaimHref } from '../../screens/warranty';
import { FailureWords, useFieldFailure } from '../screens/failure';
import { FormFailure } from './form-failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { useProductOptions } from './product-options';

const FORM = 'claim-new';
/** The choice of a person who does not know the product: it is found later, on the claim. */
const UNKNOWN = 'unknown';
/** A customer search looks from three letters or digits (`CUSTOMER_SEARCH_MIN_CHARS`). */
const SEARCH_FROM = 3;
const FOUND_MOST = 20;

interface FoundCustomer {
  accountId: string;
  name: string;
  about: string;
}

/** The customers the words find, each once however many companies they buy from. */
async function findCustomers(q: string): Promise<FoundCustomer[]> {
  const result = await listCustomers({ q, limit: FOUND_MOST });
  if (!result.ok) throw new Error(result.error);
  const found = new Map<string, FoundCustomer>();
  for (const { accountId, name, village, phoneLast4 } of result.data.items) {
    if (found.has(accountId)) continue;
    const about = [village, phoneLast4 === null ? null : `…${phoneLast4}`].filter(
      (x) => x !== null,
    );
    found.set(accountId, { accountId, name, about: about.join(', ') });
  }
  return [...found.values()];
}

/**
 * Start a claim (docs/03-roadmap-appendix/phase3.md §7.5): the customer, which of their products has
 * the fault, and what is wrong in their words. Each product says until when its warranty runs, and
 * one a claim cannot be started on says why; a person who does not know which it is leaves it to
 * the store. The product names the company, so it is asked only where no product does.
 */
export function NewClaimForm({
  companies,
  back,
}: {
  /** The companies the person starts claims in, by name. */
  companies: Readonly<Record<number, string>>;
  back: { href: string; label: string };
}) {
  const t = useTranslations('warranty.begin');
  const common = useTranslations('common');
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [text, setText] = useState('');
  const [customer, setCustomer] = useState<FoundCustomer>();
  const [found, setFound] = useState<CustomerProductsDto>();
  const [choice, setChoice] = useState<string>();
  const [company, setCompany] = useState<string>();
  const [fault, setFault] = useState('');
  const [tried, setTried] = useState(false);
  const products = useQuery<CustomerProductsDto>(customer?.accountId);
  const raise = useCommand(raiseWarrantyClaim);
  const { fieldError, formFailure } = useFieldFailure(raise.failure, ['reportedFault']);

  const own = (id: number) => id in companies;
  const shown = (found?.products ?? []).filter((product) => own(product.entityId));
  const theirs = (found?.entityIds ?? []).filter(own);
  const options = useProductOptions(shown, theirs.length > 1 ? companies : undefined);
  const product = shown.find((each) => each.serialId === choice);
  const asksCompany = choice === UNKNOWN && theirs.length > 1;
  const entityId =
    product?.entityId ??
    (theirs.length === 1 ? theirs[0] : company && Number(company)) ??
    undefined;
  const missing = {
    customer: customer === undefined,
    product: found !== undefined && choice === undefined,
    company: asksCompany && company === undefined,
    fault: fault.trim().length < 3,
  };
  const changes =
    (customer === undefined ? 0 : 1) +
    (choice === undefined ? 0 : 1) +
    (fault.trim() === '' ? 0 : 1);
  const guard = useLeaveGuard((changes > 0 || text.trim() !== '') && !raise.pending);

  const read = (accountId: string) => {
    products.load(() => listCustomerProducts({ accountId }), setFound);
  };
  const clear = () => {
    setCustomer(undefined);
    setFound(undefined);
    setChoice(undefined);
    setCompany(undefined);
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (raise.pending) return;
    setTried(true);
    if (
      Object.values(missing).some(Boolean) ||
      customer === undefined ||
      choice === undefined ||
      entityId === undefined ||
      entityId === ''
    ) {
      // Once the sentences stand there, the keyboard goes to the first thing that is wrong.
      requestAnimationFrame(() => {
        form.current
          ?.querySelector<HTMLElement>(
            '[aria-invalid="true"], fieldset[aria-describedby] input:not(:disabled)',
          )
          ?.focus();
      });
      return;
    }
    raise.run(
      {
        entityId,
        ...(choice === UNKNOWN ? { accountId: customer.accountId } : { serialId: choice }),
        reportedFault: fault.trim(),
      },
      (claim) => {
        toast.success(t('started', { claim: claim.claimNo }));
        router.push(warrantyClaimHref(entityId, claim.id));
      },
    );
  };

  return (
    <FormPage
      title={t('title')}
      description={t('about')}
      back={back}
      changes={changes}
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            guard.ask(() => {
              router.push(CLAIMS_PATH);
            });
          }}
        >
          {common('notNow')}
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={raise.pending}>
          <DoneIcon aria-hidden />
          {t('submit')}
        </Button>
      }
    >
      <form ref={form} id={FORM} onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <Field
          id="claim-customer"
          label={t('customer')}
          helper={
            customer === undefined || customer.about === '' ? t('customerSearch') : customer.about
          }
          error={tried && missing.customer ? t('customerMissing') : undefined}
        >
          <SuggestBox
            text={text}
            onTextChange={(next) => {
              setText(next);
              clear();
            }}
            find={findCustomers}
            from={SEARCH_FROM}
            itemKey={(each) => each.accountId}
            item={(each) => (
              <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">{each.name}</span>
                <span className="text-text-muted">{each.about}</span>
              </span>
            )}
            onChoose={(each) => {
              clear();
              setText(each.name);
              setCustomer(each);
              read(each.accountId);
            }}
            words={{
              list: t('find.list'),
              waiting: t('find.waiting'),
              nothing: t('find.nothing'),
              failed: t('find.failed'),
              again: common('tryAgain'),
              found: (count) => t('find.found', { count }),
            }}
          />
        </Field>
        <div aria-live="polite" className="empty:hidden">
          {products.pending ? <p className="text-text-muted">{t('productsWaiting')}</p> : null}
          {customer !== undefined && products.failure !== undefined && !products.pending ? (
            <div className="flex flex-col items-start gap-2">
              <FailureWords failure={products.failure} />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  read(customer.accountId);
                }}
              >
                {common('tryAgain')}
              </Button>
            </div>
          ) : null}
        </div>
        {found === undefined || customer === undefined ? null : (
          <>
            <RadioField
              legend={t('product')}
              name="product"
              value={choice}
              onValueChange={setChoice}
              options={[
                ...options,
                {
                  value: UNKNOWN,
                  label: t('unknown'),
                  detail: shown.length === 0 ? t('noneNote') : t('unknownNote'),
                },
              ]}
              error={tried && missing.product ? t('productMissing') : undefined}
            />
            {asksCompany ? (
              <RadioField
                legend={t('company')}
                name="company"
                value={company}
                onValueChange={setCompany}
                options={theirs.map((id) => ({ value: String(id), label: companies[id] ?? '' }))}
                error={tried && missing.company ? t('companyMissing') : undefined}
              />
            ) : null}
          </>
        )}
        <Field
          id="claim-new-fault"
          label={t('fault')}
          helper={t('faultNote')}
          error={tried && missing.fault ? t('faultMissing') : fieldError('reportedFault')}
        >
          <Textarea
            rows={4}
            maxLength={1000}
            value={fault}
            onChange={(event) => {
              setFault(event.target.value);
            }}
          />
        </Field>
        <FormFailure failure={formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}
