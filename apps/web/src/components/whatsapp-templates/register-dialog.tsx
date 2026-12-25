'use client';

import type { WhatsAppTemplateDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { registerWhatsAppTemplate } from '../../actions/whatsapp-templates';
import {
  WHATSAPP_BUTTON_KINDS,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_HEADERS,
  WHATSAPP_TEMPLATE_PURPOSES,
} from '../../screens/contract-values';
import { blankMark, countBlanks } from '../../screens/messaging/template-blanks';
import { useFormChanges } from '../companies/form-changes';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** WhatsApp's own limit on a template's buttons. */
const MAX_BUTTONS = 10;

/** The company's template already registered under a name; every template is in English. */
export function registeredAs(
  registered: readonly WhatsAppTemplateDto[],
  name: string,
): WhatsAppTemplateDto | undefined {
  return registered.find((tpl) => tpl.name === name.trim());
}

/**
 * Asked before a registered template is changed: what is registered under the name now, so a form
 * filled in from nothing never takes the buttons or the kind of an approved template by mistake.
 */
export function ChangeRegistered({
  company,
  current,
  onBack,
  onChange,
}: {
  company: string;
  current: WhatsAppTemplateDto;
  onBack: () => void;
  onChange: () => void;
}) {
  const t = useTranslations('whatsappTemplates.register');
  const values = useTranslations('activity.values');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const details: [string, string][] = [
    [t('label'), current.label],
    [t('kind'), values(`whatsappTemplateCategory.${current.category}`)],
    [
      t('blanks'),
      current.params.length === 0
        ? t('blanksNone')
        : current.params.map((param, i) => `${blankMark(i + 1)} ${param}`).join(', '),
    ],
    [t('header'), t(`headers.${current.header}`)],
    [
      t('buttons'),
      current.buttons.length === 0
        ? t('blanksNone')
        : current.buttons.map((b) => `${b.text} (${t(`buttonKinds.${b.kind}`)})`).join(', '),
    ],
    [
      t('use'),
      current.purpose === null
        ? t('useNone')
        : values(`whatsappTemplatePurpose.${current.purpose}`),
    ],
  ];
  return (
    <section aria-labelledby="template-change" className="flex flex-col gap-4">
      <h3 id="template-change" ref={heading} tabIndex={-1} className="font-medium">
        {t('changeTitle')}
      </h3>
      <p className="text-body">{t('changeIntro', { name: current.name, company })}</p>
      <dl className="grid gap-x-4 gap-y-2 text-body sm:grid-cols-[auto_1fr]">
        {details.map(([term, detail]) => (
          <div key={term} className="contents">
            <dt className="text-text-muted">{term}</dt>
            <dd className="min-w-0 break-words">{detail}</dd>
          </div>
        ))}
      </dl>
      <DialogFooter>
        <Button variant="secondary" onClick={onBack}>
          {t('changeBack')}
        </Button>
        <Button onClick={onChange}>{t('changeIt')}</Button>
      </DialogFooter>
    </section>
  );
}

/**
 * Settings › Message templates, Register a template: a company's template recorded as it was sent
 * to WhatsApp for review (`messaging.template.register`): its name, what staff read for it, its
 * kind, what each blank of its message stands for, its buttons, its picture or document, and
 * whether the system sends it by itself. The message is read here for its blanks alone and never
 * kept or sent: the wording, its review and its approval are WhatsApp's.
 */
export function RegisterDialog({
  company,
  registered,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  company: { id: number; name: string };
  /** The company's templates now: one of the same name is changed only once the person agrees. */
  registered: readonly WhatsAppTemplateDto[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (template: WhatsAppTemplateDto) => void;
}) {
  const t = useTranslations('whatsappTemplates.register');
  const common = useTranslations('common');
  const values = useTranslations('activity.values');
  const { run, pending, failure } = useCommand(registerWhatsAppTemplate);
  const { changes, ref, onInput } = useFormChanges();
  const guard = useLeaveGuard(changes > 0);
  const leave = () => {
    if (!pending) guard.ask(onClose);
  };
  const [message, setMessage] = useState('');
  // The rows shown, each by a number of its own, so removing one keeps what the others hold.
  const [buttons, setButtons] = useState<number[]>([]);
  const [nextButton, setNextButton] = useState(1);
  const [checked, setChecked] = useState(false);
  // The change of a registered name, waiting for the person to agree to it.
  const [asking, setAsking] = useState<{
    current: WhatsAppTemplateDto;
    input: Record<string, unknown>;
  }>();
  const blanks = countBlanks(message);
  const marks = { first: blankMark(1), second: blankMark(2) };
  const failures = useFieldFailure(failure, [
    'name',
    'label',
    'category',
    ...Array.from({ length: blanks ?? 0 }, (_, i) => `params.${String(i)}`),
    ...buttons.map((_, i) => `buttons.${String(i)}`),
  ]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setChecked(true);
    if (pending || blanks === undefined || message.trim() === '') return;
    const data = new FormData(e.currentTarget);
    const purpose = formText(data, 'purpose');
    const input = {
      entityId: company.id,
      name: formText(data, 'name'),
      label: formText(data, 'label'),
      category: formText(data, 'category'),
      header: formText(data, 'header'),
      purpose: purpose === '' ? null : purpose,
      params: Array.from({ length: blanks }, (_, i) => formText(data, `blank-${String(i + 1)}`)),
      buttons: buttons.map((row) => ({
        kind: formText(data, `button-kind-${String(row)}`),
        text: formText(data, `button-text-${String(row)}`),
      })),
    };
    const current = registeredAs(registered, input.name);
    if (current === undefined) save(input, false);
    else setAsking({ current, input });
  }

  function save(input: Record<string, unknown>, change: boolean) {
    run({ ...input, change }, (saved) => {
      toast.success(t(change ? 'changed' : 'saved', { template: saved.label }));
      onSaved(saved);
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) leave();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('intro', { company: company.name })}</DialogDescription>
        </DialogHeader>
        {asking === undefined ? null : (
          <ChangeRegistered
            company={company.name}
            current={asking.current}
            onBack={() => {
              setAsking(undefined);
            }}
            onChange={() => {
              setAsking(undefined);
              save(asking.input, true);
            }}
          />
        )}
        {/* Kept while the question is asked, so going back finds what was filled in. */}
        <form
          onSubmit={submit}
          className={asking === undefined ? 'flex flex-col gap-4' : 'hidden'}
          noValidate
          ref={ref}
          onInput={onInput}
        >
          <Field
            id="template-name"
            label={t('name')}
            helper={t('nameHelper')}
            error={failures.fieldError('name')}
          >
            <Input
              name="name"
              required
              maxLength={512}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          <Field
            id="template-label"
            label={t('label')}
            helper={t('labelHelper')}
            error={failures.fieldError('label')}
          >
            <Input name="label" required maxLength={60} autoComplete="off" />
          </Field>
          <Field
            id="template-category"
            label={t('kind')}
            helper={t('kindHelper')}
            error={failures.fieldError('category')}
          >
            <Select name="category" defaultValue="" required>
              <option value="" disabled>
                {t('chooseKind')}
              </option>
              {WHATSAPP_TEMPLATE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {values(`whatsappTemplateCategory.${category}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="template-message"
            label={t('message')}
            helper={t('messageHelper', marks)}
            error={
              blanks === undefined
                ? t('messageBlanks', marks)
                : checked && message.trim() === ''
                  ? t('messageMissing')
                  : undefined
            }
          >
            <Textarea
              name="message"
              value={message}
              onChange={(e) => {
                setMessage(e.currentTarget.value);
              }}
              required
              rows={4}
              maxLength={4096}
            />
          </Field>
          {Array.from({ length: blanks ?? 0 }, (_, i) => i + 1).map((n) => (
            <Field
              key={n}
              id={`template-blank-${String(n)}`}
              label={t('blank', { mark: blankMark(n) })}
              helper={n === 1 ? t('blankHelper') : undefined}
              error={failures.fieldError(`params.${String(n - 1)}`)}
            >
              <Input name={`blank-${String(n)}`} required maxLength={60} autoComplete="off" />
            </Field>
          ))}
          <Field id="template-header" label={t('header')} helper={t('headerHelper')}>
            <Select name="header" defaultValue="none">
              {WHATSAPP_TEMPLATE_HEADERS.map((header) => (
                <option key={header} value={header}>
                  {t(`headers.${header}`)}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 font-medium">{t('buttons')}</legend>
            {buttons.map((row, i) => (
              <div key={row} className="grid gap-3 sm:grid-cols-2">
                <Field
                  id={`template-button-kind-${String(row)}`}
                  label={t('buttonKind', { number: i + 1 })}
                >
                  <Select name={`button-kind-${String(row)}`} defaultValue="quick_reply">
                    {WHATSAPP_BUTTON_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {t(`buttonKinds.${kind}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  id={`template-button-text-${String(row)}`}
                  label={t('buttonText', { number: i + 1 })}
                  error={failures.fieldError(`buttons.${String(i)}`)}
                  actions={
                    <Button
                      variant="ghost"
                      aria-label={t('removeButtonLabel', { number: i + 1 })}
                      onClick={() => {
                        setButtons((all) => all.filter((other) => other !== row));
                      }}
                    >
                      {t('removeButton')}
                    </Button>
                  }
                >
                  <Input
                    name={`button-text-${String(row)}`}
                    required
                    maxLength={25}
                    autoComplete="off"
                  />
                </Field>
              </div>
            ))}
            {buttons.length === 0 ? (
              <p className="text-text-muted text-body">{t('noButtons')}</p>
            ) : null}
            {buttons.length >= MAX_BUTTONS ? null : (
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => {
                  setButtons((all) => [...all, nextButton]);
                  setNextButton((n) => n + 1);
                }}
              >
                {t('addButton')}
              </Button>
            )}
          </fieldset>
          <Field id="template-purpose" label={t('use')} helper={t('useHelper')}>
            <Select name="purpose" defaultValue="">
              <option value="">{t('useNone')}</option>
              {WHATSAPP_TEMPLATE_PURPOSES.map((purpose) => (
                <option key={purpose} value={purpose}>
                  {values(`whatsappTemplatePurpose.${purpose}`)}
                </option>
              ))}
            </Select>
          </Field>
          <FailureMessage failure={failures.formFailure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={leave}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
        {guard.question}
      </DialogContent>
    </Dialog>
  );
}
