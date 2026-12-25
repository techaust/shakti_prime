'use client';

import type { ButtonProps } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { askForDocuments } from '../../actions/document-collection';
import { ActButton } from './act-question';

/** Whom the papers are asked of, and for which step. */
export interface PapersAsked {
  entityId: number;
  projectId: string;
  stepKey: string;
  /** Null for a customer since anonymised. */
  customer: string | null;
  /** The papers of the step not filed yet that the customer gives, by name. */
  papers: string;
  /** Those somebody else gives, which the message leaves out; empty when there are none. */
  notAsked: string;
}

/**
 * Ask on WhatsApp for the papers of a step, with one question before it: a message to a customer
 * is not taken back, and goes once a day for each step.
 */
export function AskPapers({
  asked,
  label,
  ...look
}: {
  asked: PapersAsked;
  label?: string;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const t = useTranslations('projects.ask');
  const button = useTranslations('projects.waiting.button');
  const name = asked.customer ?? t('customer');
  return (
    <ActButton
      {...look}
      label={label}
      action={askForDocuments}
      input={() => ({
        entityId: asked.entityId,
        projectId: asked.projectId,
        stepKey: asked.stepKey,
      })}
      title={t('title', { name })}
      detail={[
        t('detail', { name, papers: asked.papers }),
        asked.notAsked === '' ? undefined : t('notAsked', { papers: asked.notAsked }),
      ]
        .filter((words) => words !== undefined)
        .join(' ')}
      confirmLabel={t('confirm')}
      done={t('done')}
    >
      {button('ask')}
    </ActButton>
  );
}
