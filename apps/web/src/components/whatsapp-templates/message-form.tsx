'use client';

import type { RegisteredTemplateDto } from '@shakti/contracts';
import { Button, Field, Select, StatusBadge, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { setWhatsAppMilestone } from '../../actions/whatsapp-templates';
import type { PageCompany } from '../../screens/company-page';
import { formatDate } from '../../screens/format';
import type { CompanyMessage } from '../../screens/messaging/message-state';
import { useFormChanges } from '../companies/form-changes';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { MessageStateBadge } from './message-state-badge';
import { REVIEW_TONE } from './registered-templates';

const FORM = 'message';

/**
 * One message a company sends by itself: the template it is sent with, what it carries, and whether
 * customers get it. A message that goes out needs a template, so Save without one says so on the
 * box; one that is switched off does not.
 */
export function MessageForm({
  company,
  current,
  templates,
}: {
  company: PageCompany;
  current: CompanyMessage<RegisteredTemplateDto>;
  /** The company's templates that fit this message, by the command's own rule. */
  templates: readonly RegisteredTemplateDto[];
}) {
  const t = useTranslations('whatsappTemplates');
  const values = useTranslations('activity.values');
  const common = useTranslations('common');
  const router = useRouter();
  const { message } = current;
  const name = values(`whatsappMilestone.${message}`);
  const list = `/settings/whatsapp-templates?company=${String(company.id)}` as const;
  const { run, pending, failure } = useCommand(setWhatsAppMilestone);
  const failures = useFieldFailure(failure, ['templateId']);
  const { changes, ref, onInput } = useFormChanges();
  const guard = useLeaveGuard(changes > 0);
  // The one set today may no longer fit, as after a change of its blanks; then none is chosen.
  const [chosen, setChosen] = useState(
    templates.some((tpl) => tpl.id === current.template?.id) ? (current.template?.id ?? '') : '',
  );
  const [missing, setMissing] = useState(false);
  const [active, setActive] = useState(current.isActive);
  const template = templates.find((tpl) => tpl.id === chosen);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const templateId = formText(data, 'templateId');
    if (templateId === '' && active) {
      setMissing(true);
      document.getElementById('message-template')?.focus();
      return;
    }
    run(
      {
        entityId: company.id,
        milestone: message,
        templateId: templateId === '' ? null : templateId,
        isActive: active,
      },
      () => {
        toast.success(t('saved', { update: name }));
        router.push(list);
      },
    );
  }

  return (
    <FormPage
      title={name}
      description={`${company.name}. ${t(`when.${message}`)}`}
      back={{ href: list, label: t('title') }}
      badge={<MessageStateBadge state={current.state} />}
      changes={changes}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('save')}
        </Button>
      }
      cancel={
        <Button variant="secondary" asChild>
          <Link href={list}>{common('cancel')}</Link>
        </Button>
      }
    >
      <form
        id={FORM}
        onSubmit={submit}
        className="flex flex-col gap-5"
        noValidate
        ref={ref}
        onInput={onInput}
      >
        <Field
          id="message-template"
          label={t('template')}
          helper={templates.length === 0 ? t('noFit') : t('templateHelper')}
          error={
            missing && chosen === '' && active ? (
              <span role="alert">{t('noTemplate')}</span>
            ) : (
              failures.fieldError('templateId')
            )
          }
        >
          <Select
            name="templateId"
            value={chosen}
            required={active}
            onChange={(e) => {
              setChosen(e.currentTarget.value);
              setMissing(false);
            }}
          >
            <option value="">{t('choose')}</option>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.status === 'approved'
                  ? tpl.label
                  : t('notApprovedOption', {
                      template: tpl.label,
                      status: values(`whatsappTemplateStatus.${tpl.status}`),
                    })}
              </option>
            ))}
          </Select>
        </Field>
        {template === undefined ? null : (
          <div className="flex flex-col items-start gap-1.5">
            <h2 className="font-medium">{t('review')}</h2>
            <p className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={REVIEW_TONE[template.status]}>
                {values(`whatsappTemplateStatus.${template.status}`)}
              </StatusBadge>
              {template.statusAt === null ? null : (
                <span className="text-text-muted">
                  {t('since', { date: formatDate(template.statusAt) })}
                </span>
              )}
            </p>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <h2 className="font-medium">{t('carriesHeading')}</h2>
          <p className="text-text-muted">{t(`carries.${message}`)}</p>
        </div>
        <CheckField
          name="isActive"
          label={t('active')}
          detail={t('activeDetail')}
          checked={active}
          onChange={(e) => {
            setActive(e.currentTarget.checked);
          }}
        />
        <FailureMessage failure={failures.formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}
