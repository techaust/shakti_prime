'use client';

import type { LeadSourceDto, PipelineDto } from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { Fold } from '@shakti/ui/fold';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { takeEnquiry } from '../../actions/crm';
import {
  ACCOUNT_TYPES,
  asksPlace,
  buildLeadInput,
  CHECKED_BOXES,
  chosenCompany,
  CUSTOMER_LANGUAGES,
  IMPLIED_KINDS,
  pipelinesFor,
  SITE_TYPES,
  WALK_IN_SOURCE,
  type BoxProblem,
  type CheckedBox,
  type LeadFormFields,
  type WalkInConsent,
} from '../../screens/lead-form';
import { leadPageHref } from '../../screens/lead-page';
import { SignalPlace } from '../calling/signal-place';
import { FailureLater, useFieldFailureLater } from '../screens/failure-later';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { BarRoom } from './bar-room';
import { withMissingChoice } from './missing-choice';
import { LocalityOptions, PinHint, usePinLookup } from './pin-lookup';
import { useFormGuard, useTypedEarly } from './use-form-guard';

/** The boxes the server's answer may be about, by the name it gives them. */
const FIELDS = [
  'entityId',
  'pipelineKey',
  'contact.name',
  'contact.phone',
  'contact.preferredLanguage',
  'account.type',
  'account.name',
  'site.village',
  'site.type',
  'site.pin',
  'sourceCode',
  'referralCode',
  'consent',
] as const;
/** Those behind "More about the customer and the place", which opens when one of them is wrong. */
const FOLDED: readonly string[] = [
  'contact.preferredLanguage',
  'account.type',
  'account.name',
  'site.type',
  'site.pin',
  'sourceCode',
  'referralCode',
];

type Problems = Partial<Record<CheckedBox, BoxProblem>>;
/** Seldom needed, so it comes beside the page's own code. */
const loadHanded = () => import('../../calls/new-lead-phone');
const loadCheck = () => import('../../screens/lead-check').then((m) => m.leadProblems);

const BOX_ID: Record<Exclude<CheckedBox, 'pipelineKey'>, string> = {
  entityId: 'lead-company',
  name: 'lead-name',
  phone: 'lead-phone',
  village: 'lead-village',
  pin: 'lead-pin',
};

export interface LeadFormCompany {
  id: number;
  name: string;
  mayMakeDealer: boolean;
  /** The person calls for this company, so the form offers to call once it is saved. */
  mayCall: boolean;
}

/**
 * New lead (docs/runs/phase7/vs-customers.md, point 11): one form for a call and for a customer at
 * the counter. A name, a number and what they want stand first; the kind of customer and of place
 * follow from what they want, and the rest is folded. Every box that is wrong says so under itself,
 * all at once, and the first takes the focus. A press on Save sends the lead once, however often it
 * is pressed.
 *
 * At the counter (`counter`) the lead's source is always the walk-in, the customer's consent is
 * asked once its wording exists, and the form stays open and empty for the next customer. For a
 * customer who is known (`customer`) only the enquiry is asked. The screen-pop opens a fresh form
 * with the caller's number in it (TEL-05).
 */
export function NewLeadForm({
  companies,
  pipelines,
  sources = [],
  initialEntityId,
  counter = false,
  consent,
  customer,
  cancelHref,
  callIcon,
}: {
  companies: readonly LeadFormCompany[];
  pipelines: readonly PipelineDto[];
  sources?: readonly LeadSourceDto[];
  /** The company to start with when the person may choose it. */
  initialEntityId?: number | undefined;
  counter?: boolean;
  /** The consent wording shown at the counter, with what it records; undefined until it exists. */
  consent?: (WalkInConsent & { text: string }) | undefined;
  customer?: { id: string; name: string } | undefined;
  /** Where Cancel goes: the page the form was opened from. */
  cancelHref: Route;
  /** Drawn by the server, so that no page carries its lines as code. */
  callIcon?: ReactNode;
}) {
  const t = useTranslations('leadNew');
  const leads = useTranslations('leads');
  const router = useRouter();
  const known = customer !== undefined;
  const { run, pending, failure } = useCommand(takeEnquiry);
  const { fieldError, formFailure } = useFieldFailureLater(
    // Where the checks could not be fetched, the command's answer is the first to say it.
    withMissingChoice(failure, {
      entityId: t('problem.company'),
      pipelineKey: t('problem.wants'),
    }),
    FIELDS,
  );
  const [entityId, setEntityId] = useState(
    companies.length === 1 ? companies[0]?.id : companies.find((c) => c.id === initialEntityId)?.id,
  );
  const [pipelineKey, setPipelineKey] = useState<string>();
  const [siteType, setSiteType] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const formRef = useRef<HTMLFormElement>(null);
  const check = useRef<Awaited<ReturnType<typeof loadCheck>>>(undefined);
  const checking = useRef(false);
  const guard = useFormGuard(formRef);
  const { setPin, found } = usePinLookup();

  // What was chosen and typed before the page was ready counts as if it came now.
  useTypedEarly(formRef, (form) => {
    const data = new FormData(form);
    if (companies.length > 1) setEntityId(chosenCompany(formText(data, 'entityId')));
    setPipelineKey(formText(data, 'pipelineKey') || undefined);
    setSiteType(formText(data, 'siteType'));
    setPin(formText(data, 'pin'));
  });
  useEffect(() => {
    loadCheck().then(
      (loaded) => {
        check.current = loaded;
      },
      () => undefined,
    );
  }, []);
  useEffect(() => {
    // The number of a call the screen-pop opened this form for, never over what was typed.
    let here = true;
    loadHanded().then(
      ({ takeHandedPhone, typedPhone }) => {
        if (!here) return;
        const handed = takeHandedPhone();
        const phone = formRef.current?.querySelector<HTMLInputElement>('[name="phone"]');
        if (handed !== undefined && phone?.value === '') phone.value = typedPhone(handed);
      },
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, []);
  useEffect(() => {
    const form = formRef.current;
    if (form === null) return;
    // At the counter the first box is ready to type in; one who has begun stays where they are.
    if (counter && !form.contains(document.activeElement)) {
      form.querySelector<HTMLElement>('select, input:not([type="hidden"])')?.focus();
    }
  }, [counter]);

  const company = companies.find((c) => c.id === entityId);
  const offered = pipelinesFor(pipelines, entityId);
  const chosen = offered.find((p) => p.key === pipelineKey);
  const segment = chosen?.segment;
  const place = asksPlace({ segment, siteType });
  const mayCall = !counter && (company?.mayCall ?? companies.some((c) => c.mayCall));
  // Dealer is offered only where the person may make one; anyone else enters a dealer's enquiry as
  // a business, and an Executive makes them a dealer when their terms are set (DOM-1).
  const mayMakeDealer = company?.mayMakeDealer ?? companies.every((c) => c.mayMakeDealer);
  const accountTypes = mayMakeDealer
    ? ACCOUNT_TYPES
    : ACCOUNT_TYPES.filter((type) => type !== 'dealer');

  const problemOf = (box: CheckedBox, field: (typeof FIELDS)[number]) => {
    const problem = problems[box];
    return problem === undefined
      ? fieldError(field)
      : t(`problem.${problem.key}`, { count: problem.count ?? 0 });
  };
  // Once a box in it was wrong it stays open, also when that box is mended.
  const [foldOpen, setFoldOpen] = useState(false);
  const wrongInFold =
    problems.pin !== undefined ||
    (failure?.field !== undefined && FOLDED.some((name) => failure.field === name));

  if (wrongInFold && !foldOpen) setFoldOpen(true);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || checking.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => formText(data, name);
    const fields: LeadFormFields = {
      entityId: text('entityId'),
      pipelineKey: chosen?.key ?? '',
      segment,
      name: text('name'),
      phone: text('phone'),
      accountType: text('accountType'),
      siteType: text('siteType'),
      accountName: text('accountName'),
      language: text('language'),
      village: text('village'),
      pin: text('pin'),
      sourceCode: counter ? WALK_IN_SOURCE : text('sourceCode'),
      referralCode: text('referralCode'),
      consent: consent !== undefined && data.get('consent') === 'yes' ? consent : undefined,
    };
    if (check.current !== undefined) {
      send(form, fields, check.current(fields, known));
      return;
    }
    // Pressed before the checks are here. Where they cannot come, the command checks alone.
    checking.current = true;
    void loadCheck()
      .then((ready) => ready(fields, known))
      .catch((): Problems => ({}))
      .then((wrong) => {
        checking.current = false;
        send(form, fields, wrong);
      });
  }

  /** Sends the lead, or shows every box that is wrong and goes to the first. */
  function send(form: HTMLFormElement, fields: LeadFormFields, wrong: Problems) {
    setProblems(wrong);
    const first = CHECKED_BOXES.find((box) => wrong[box] !== undefined);
    if (first !== undefined) {
      const box =
        first === 'pipelineKey'
          ? form.querySelector<HTMLElement>('[name="pipelineKey"]')
          : document.getElementById(BOX_ID[first]);
      // A box in the fold can take the focus once the fold is open.
      window.setTimeout(() => box?.focus(), 0);
      return;
    }
    run(buildLeadInput(fields, customer?.id), (lead) => {
      const name = customer?.name ?? fields.name;
      // A repeat enquiry was added to the customer's open lead (CRM-03); one for a colleague's
      // customer went to that colleague (RPT-04).
      const routed = lead.outcome === 'routed';
      if (routed) {
        toast.success(t(counter ? 'routedNext' : 'routed', { colleague: lead.colleagueName }));
      } else if (lead.outcome === 'attached') {
        toast.success(t('attached', { name: lead.account.name }));
      } else toast.success(t(counter ? 'doneNext' : 'done', { name }));
      if (!counter) {
        guard.saved();
        router.push(routed ? '/leads' : leadPageHref(lead.entityId, lead.id));
        return;
      }
      form.reset();
      setPipelineKey(undefined);
      setSiteType('');
      setPin('');
      form.querySelector<HTMLElement>('[name="name"]')?.focus();
      guard.saved();
    });
  }

  return (
    <SignalPlace>
      <form
        ref={formRef}
        // Pressed before the page's scripts are here, the browser sends the form itself: never with
        // the customer's name and number in the address.
        method="post"
        onSubmit={submit}
        {...guard.boxes}
        className="flex max-w-xl flex-col gap-5"
        noValidate
      >
        {companies.length === 1 ? (
          <input type="hidden" name="entityId" value={String(companies[0]?.id ?? '')} />
        ) : (
          <Field
            id={BOX_ID.entityId}
            label={t('company')}
            error={problemOf('entityId', 'entityId')}
          >
            <Select
              name="entityId"
              required
              value={entityId === undefined ? '' : String(entityId)}
              onChange={(event) => {
                setEntityId(chosenCompany(event.currentTarget.value));
              }}
            >
              <option value="">{t('choose')}</option>
              {companies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {known ? null : (
          <>
            <Field id={BOX_ID.name} label={t('name')} error={problemOf('name', 'contact.name')}>
              <Input name="name" required maxLength={120} autoComplete="off" />
            </Field>
            <Field id={BOX_ID.phone} label={t('phone')} error={problemOf('phone', 'contact.phone')}>
              <Input
                name="phone"
                type="tel"
                inputMode="tel"
                required
                maxLength={20}
                autoComplete="off"
              />
            </Field>
          </>
        )}
        <RadioField
          name="pipelineKey"
          legend={t('wants')}
          look="chips"
          value={chosen?.key}
          onValueChange={setPipelineKey}
          options={offered.map((p) => ({ value: p.key, label: p.name }))}
          error={problemOf('pipelineKey', 'pipelineKey')}
        />
        {place ? (
          <>
            <Field
              id={BOX_ID.village}
              label={t('village')}
              helper={t('villageHelper')}
              error={problemOf('village', 'site.village')}
            >
              <Input
                name="village"
                maxLength={120}
                autoComplete="off"
                list="lead-village-offices"
              />
            </Field>
            <LocalityOptions id="lead-village-offices" found={found} />
          </>
        ) : null}
        <Fold title={t(known ? 'moreKnown' : 'more')} {...(foldOpen ? { open: true } : {})}>
          <div className="flex flex-col gap-4">
            <p className="text-text-muted">{t('moreHelper')}</p>
            {known ? null : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    id="lead-account-type"
                    label={t('accountType')}
                    helper={mayMakeDealer ? undefined : t('accountTypeHelper')}
                    error={fieldError('account.type')}
                  >
                    <Select name="accountType" defaultValue="">
                      <option value="">
                        {segment === undefined
                          ? t('accountTypeLater')
                          : t('accountTypeImplied', {
                              kind: leads(`accountType.${IMPLIED_KINDS[segment].account}`),
                            })}
                      </option>
                      {accountTypes.map((type) => (
                        <option key={type} value={type}>
                          {leads(`accountType.${type}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    id="lead-language"
                    label={t('language')}
                    error={fieldError('contact.preferredLanguage')}
                  >
                    <Select name="language" defaultValue="hinglish">
                      {CUSTOMER_LANGUAGES.map((language) => (
                        <option key={language} value={language}>
                          {leads(`language.${language}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field
                  id="lead-account-name"
                  label={t('accountName')}
                  helper={t('accountNameHelper')}
                  error={fieldError('account.name')}
                >
                  <Input name="accountName" maxLength={120} autoComplete="off" />
                </Field>
              </>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="lead-site-type" label={t('siteType')} error={fieldError('site.type')}>
                <Select
                  name="siteType"
                  value={siteType}
                  onChange={(event) => {
                    setSiteType(event.currentTarget.value);
                  }}
                >
                  <option value="">
                    {segment === undefined || IMPLIED_KINDS[segment].site === undefined
                      ? t('accountTypeLater')
                      : t('accountTypeImplied', {
                          kind: leads(`siteType.${IMPLIED_KINDS[segment].site}`),
                        })}
                  </option>
                  {SITE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {leads(`siteType.${type}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              {place ? (
                <Field
                  id={BOX_ID.pin}
                  label={t('pin')}
                  helper={found === undefined ? undefined : <PinHint found={found} />}
                  error={problemOf('pin', 'site.pin')}
                >
                  <Input
                    name="pin"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="postal-code"
                    onChange={(event) => {
                      setPin(event.currentTarget.value);
                    }}
                  />
                </Field>
              ) : null}
            </div>
            {counter ? null : (
              <Field id="lead-source" label={t('source')} error={fieldError('sourceCode')}>
                <Select name="sourceCode" defaultValue="">
                  <option value="">{t('sourceUnknown')}</option>
                  {sources.map((source) => (
                    <option key={source.code} value={source.code}>
                      {source.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field
              id="lead-referral"
              label={t('referral')}
              helper={t('referralHelper')}
              error={fieldError('referralCode')}
            >
              <Input
                name="referralCode"
                maxLength={12}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </Field>
          </div>
        </Fold>
        {consent === undefined ? null : (
          <CheckField
            name="consent"
            value="yes"
            label={consent.text}
            error={fieldError('consent')}
          />
        )}
        <FailureLater failure={formFailure} />
        {/* On a phone they stay in sight over the bar of screens, as the other pages' buttons do. */}
        <div
          data-action-bar
          className="form-foot flex flex-wrap gap-2 max-md:[&>*]:flex-1 md:justify-end"
        >
          <Button variant="secondary" asChild>
            <Link href={cancelHref}>{t('cancel')}</Link>
          </Button>
          <Button type="submit" pending={pending}>
            {mayCall ? callIcon : null}
            {t(mayCall ? 'submitCall' : 'submit')}
          </Button>
          <BarRoom />
        </div>
      </form>
      {guard.question}
    </SignalPlace>
  );
}
