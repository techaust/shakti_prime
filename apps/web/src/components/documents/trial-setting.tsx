'use client';

import type { DocumentSettingsDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { Switch } from '@shakti/ui/switch';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setDocumentTrial } from '../../actions/document-collection';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Whether a person looks at every paper a customer sends on WhatsApp before it is filed (J7,
 * docs/03-roadmap-appendix/phase4.md §2 question 9, PROJ-3). On for each company until an
 * Executive switches it off, which asks first: from then on clear papers are filed by themselves.
 */
export function TrialSetting({ initial }: { initial: DocumentSettingsDto }) {
  const t = useTranslations('documents.trial');
  const [settings, setSettings] = useState(initial);
  const [asking, setAsking] = useState(false);
  const save = useCommand(setDocumentTrial);

  function set(trial: boolean) {
    if (save.pending) return;
    save.run(
      { entityId: settings.entityId, trial },
      (saved) => {
        setAsking(false);
        setSettings(saved);
        toast.success(t(saved.trial ? 'savedOn' : 'savedOff'));
      },
      {
        onFailed: () => {
          setAsking(false);
        },
      },
    );
  }

  return (
    <Section title={t('heading')}>
      <div className="max-w-form">
        <Switch
          label={t('label')}
          detail={settings.trial ? t('on') : t('off')}
          checked={settings.trial}
          pending={save.pending}
          onCheckedChange={(on) => {
            if (on) set(true);
            else setAsking(true);
          }}
        />
      </div>
      <FailureMessage failure={save.failure} />
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('askTitle')}
        detail={t('askBody')}
        confirmLabel={t('switchOff')}
        keepLabel={t('keepOn')}
        serious
        pending={save.pending}
        failed={t('questionFailed')}
        onConfirm={() => {
          set(false);
        }}
      />
    </Section>
  );
}
