'use client';

import type { DocumentFlow } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { DOCUMENT_FLOWS } from '../../screens/document-values';

/**
 * The choice of project flow whose requirements a documents screen shows (Settings ›
 * Document requirements), one pressed button per flow, as the price master's
 * sections are chosen.
 */
export function FlowChoice({
  flow,
  onFlow,
  label,
}: {
  flow: DocumentFlow;
  onFlow: (flow: DocumentFlow) => void;
  /** Names the group for a screen reader. */
  label: string;
}) {
  const t = useTranslations('documents');
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {DOCUMENT_FLOWS.map((f) => (
        <Button
          key={f}
          size="sm"
          variant={f === flow ? 'primary' : 'secondary'}
          aria-pressed={f === flow}
          onClick={() => {
            onFlow(f);
          }}
        >
          {t(`flow.${f}`)}
        </Button>
      ))}
    </div>
  );
}
