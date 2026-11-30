'use client';

import type { DocumentSettingsDto } from '@shakti/contracts';
import { Button, Field, Select, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { loadDocumentSettings, setDocumentTrial } from '../../actions/document-collection';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * Settings › Document requirements, the trial (J7, docs/03-roadmap-appendix/phase4.md §2 question
 * 9, PROJ-3): while it is on, every document a customer sends on WhatsApp waits for a person. On
 * for each company until an Executive switches it off, after the first two weeks of live use.
 */
export function TrialSetting({
  companies,
  initial,
}: {
  companies: readonly { id: number; name: string }[];
  initial: DocumentSettingsDto;
}) {
  const t = useTranslations('documents.trial');
  const [settings, setSettings] = useState(initial);
  const read = useQuery<DocumentSettingsDto>();
  const save = useCommand(setDocumentTrial);

  return (
    <section
      aria-labelledby="documents-trial"
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id="documents-trial" className="text-h3">
        {t('heading')}
      </h2>
      <p className="text-text-muted">{t('intro')}</p>
      {companies.length > 1 ? (
        <Field id="trial-company" label={t('company')}>
          <Select
            value={String(settings.entityId)}
            onChange={(e) => {
              const entityId = Number(e.currentTarget.value);
              read.load(() => loadDocumentSettings({ entityId }), setSettings);
            }}
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{t('label')}</span>
        <StatusBadge tone={settings.trial ? 'warning' : 'success'}>
          {settings.trial ? t('on') : t('off')}
        </StatusBadge>
        <Button
          size="sm"
          variant="secondary"
          pending={save.pending}
          onClick={() => {
            save.run({ entityId: settings.entityId, trial: !settings.trial }, (saved) => {
              setSettings(saved);
              toast.success(t('savedToast'));
            });
          }}
        >
          {settings.trial ? t('switchOff') : t('switchOn')}
        </Button>
      </div>
      <FailureMessage failure={save.failure ?? read.failure} />
    </section>
  );
}
