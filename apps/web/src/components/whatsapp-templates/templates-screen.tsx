'use client';

import type {
  WhatsAppMilestoneDto,
  WhatsAppTemplateDto,
  WhatsAppTemplateSettingsDto,
} from '@shakti/contracts';
import { Button, EmptyState, Field, Select, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { setWhatsAppMilestone } from '../../actions/whatsapp-templates';
import { ScrollTable } from '../home/scroll-table';
import { WHATSAPP_LIVE_MILESTONE_VALUES } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

// Loaded when the form is opened: the page is read far more often than a template is registered.
const RegisterDialog = dynamic(() => import('./register-dialog').then((m) => m.RegisterDialog));

type LiveMilestone = keyof typeof WHATSAPP_LIVE_MILESTONE_VALUES;
const LIVE_MILESTONES = Object.keys(WHATSAPP_LIVE_MILESTONE_VALUES) as LiveMilestone[];

const STATUS_TONE = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  paused: 'warning',
  disabled: 'neutral',
} as const;

/**
 * The company's templates a milestone may send: those the server found fit it (its values, header
 * and buttons, by `messaging.milestone.set`'s own rule).
 */
function fitFor(
  milestone: LiveMilestone,
  templates: readonly WhatsAppTemplateDto[],
  fits: WhatsAppTemplateSettingsDto['fits'],
) {
  return templates.filter((t) =>
    fits.some((fit) => fit.templateId === t.id && fit.milestone === milestone),
  );
}

/**
 * Settings › WhatsApp templates (docs/03-roadmap-appendix/phase2.md §7.1): each company's
 * registered templates with their review state and use, and the customer updates its number sends,
 * each mapped to one of its templates. An update whose template is not approved is held, not
 * sent (WA-01). Only those who may change templates get the forms, one to register a template and
 * one per update; others read the map.
 */
export function TemplatesScreen({
  companies,
  initial,
  canChange,
}: {
  companies: readonly { id: number; name: string }[];
  initial: WhatsAppTemplateSettingsDto;
  canChange: boolean;
}) {
  const t = useTranslations('whatsappTemplates');
  const values = useTranslations('activity.values');
  const router = useRouter();
  const [milestones, setMilestones] = useState(initial.milestones);
  const [registering, setRegistering] = useState<{ id: number; name: string }>();
  const registerButtons = useRef(new Map<number, HTMLButtonElement>());
  return (
    <div className="flex flex-col gap-8">
      {companies.map((company) => {
        const templates = initial.templates.filter((tpl) => tpl.entityId === company.id);
        return (
          <section
            key={company.id}
            aria-labelledby={`company-${String(company.id)}`}
            className="flex flex-col gap-4"
          >
            <h2 id={`company-${String(company.id)}`} className="text-h3">
              {company.name}
            </h2>
            <h3 className="font-medium">{t('updatesHeading')}</h3>
            <p className="text-text-muted text-sm">{t('updatesIntro')}</p>
            <div className="flex flex-col gap-4">
              {LIVE_MILESTONES.map((milestone) => (
                <MilestoneRow
                  key={milestone}
                  entityId={company.id}
                  milestone={milestone}
                  templates={fitFor(milestone, templates, initial.fits)}
                  current={milestones.find(
                    (m) => m.entityId === company.id && m.milestone === milestone,
                  )}
                  canChange={canChange}
                  onSaved={(saved) => {
                    setMilestones((all) => [...all.filter((m) => m.id !== saved.id), saved]);
                  }}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium">{t('templatesHeading')}</h3>
              {canChange ? (
                <Button
                  ref={(button) => {
                    if (button === null) registerButtons.current.delete(company.id);
                    else registerButtons.current.set(company.id, button);
                  }}
                  variant="secondary"
                  size="sm"
                  aria-label={t('register.openLabel', { company: company.name })}
                  onClick={() => {
                    setRegistering(company);
                  }}
                >
                  {t('register.open')}
                </Button>
              ) : null}
            </div>
            {templates.length === 0 ? (
              <EmptyState message={t('noTemplates')} />
            ) : (
              <ScrollTable
                label={t('templatesCaption', { company: company.name })}
                className="rounded-none border-0 bg-transparent"
              >
                <table className="w-full text-sm">
                  <caption className="sr-only">
                    {t('templatesCaption', { company: company.name })}
                  </caption>
                  <thead>
                    <tr className="text-text-muted text-left">
                      <th scope="col" className="py-2 pe-4 font-medium">
                        {t('columns.label')}
                      </th>
                      <th scope="col" className="py-2 pe-4 font-medium">
                        {t('columns.kind')}
                      </th>
                      <th scope="col" className="py-2 pe-4 font-medium">
                        {t('columns.use')}
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        {t('columns.status')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {templates.map((tpl) => (
                      <tr key={tpl.id} className="border-border border-t">
                        <td className="py-2 pe-4">
                          <span className="block">{tpl.label}</span>
                          <span className="text-text-muted block break-all">{tpl.name}</span>
                        </td>
                        <td className="py-2 pe-4">
                          {values(`whatsappTemplateCategory.${tpl.category}`)}
                        </td>
                        <td className="py-2 pe-4">
                          {tpl.purpose === null
                            ? t('sentByPeople')
                            : values(`whatsappTemplatePurpose.${tpl.purpose}`)}
                        </td>
                        <td className="py-2">
                          <StatusBadge tone={STATUS_TONE[tpl.status]}>
                            {values(`whatsappTemplateStatus.${tpl.status}`)}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
          </section>
        );
      })}
      {registering === undefined ? null : (
        <RegisterDialog
          company={registering}
          registered={initial.templates.filter((tpl) => tpl.entityId === registering.id)}
          returnFocusTo={() => [registerButtons.current.get(registering.id)]}
          onClose={() => {
            setRegistering(undefined);
          }}
          onSaved={() => {
            setRegistering(undefined);
            // The server lists it, with the updates it fits.
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function MilestoneRow({
  entityId,
  milestone,
  templates,
  current,
  canChange,
  onSaved,
}: {
  entityId: number;
  milestone: LiveMilestone;
  templates: readonly WhatsAppTemplateDto[];
  current: WhatsAppMilestoneDto | undefined;
  canChange: boolean;
  onSaved: (saved: WhatsAppMilestoneDto) => void;
}) {
  const t = useTranslations('whatsappTemplates');
  const values = useTranslations('activity.values');
  const { run, pending, failure } = useCommand(setWhatsAppMilestone);
  const id = `milestone-${String(entityId)}-${milestone}`;
  const label = values(`whatsappMilestone.${milestone}`);
  const chosen = templates.find((tpl) => tpl.id === current?.templateId);
  const [missing, setMissing] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const templateId = formText(form, 'templateId');
    if (templateId === '') {
      setMissing(true);
      document.getElementById(id)?.focus();
      return;
    }
    run({ entityId, milestone, templateId, isActive: form.get('isActive') === 'on' }, (saved) => {
      onSaved(saved);
      toast.success(t('saved', { update: label }));
    });
  }

  if (!canChange) {
    return (
      <p>
        <span className="font-medium">{label}: </span>
        {chosen === undefined
          ? t('notSet')
          : current?.isActive === false
            ? t('offWith', { template: chosen.label })
            : chosen.label}
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <Field
        id={id}
        label={label}
        helper={templates.length === 0 ? t('noFit') : t(`helper.${milestone}`)}
        error={missing ? t('noTemplate') : undefined}
        actions={
          <Button
            type="submit"
            variant="secondary"
            pending={pending}
            disabled={templates.length === 0}
          >
            {t('save')}
          </Button>
        }
      >
        <Select
          name="templateId"
          defaultValue={current?.templateId ?? ''}
          required
          onChange={() => {
            setMissing(false);
          }}
        >
          <option value="" disabled>
            {t('choose')}
          </option>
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
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          className="accent-accent size-4"
          defaultChecked={current?.isActive ?? true}
        />
        {t('active')}
      </label>
      <FailureMessage failure={failure} />
    </form>
  );
}
