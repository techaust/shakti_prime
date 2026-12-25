'use client';

import type { DocumentRequirementKey } from '@shakti/contracts';
import { Button, toast, type ButtonProps } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { askForDocuments } from '../../actions/document-collection';
import { PAPER_GIVERS } from '../../screens/document-values';
import { useAsRead } from '../screens/use-as-read';
import { useAct } from './use-act';

/** Whom the papers are asked of, and for which step. */
export interface PapersAsked {
  entityId: number;
  projectId: string;
  stepKey: string;
  /** Null for a customer since anonymised. */
  customer: string | null;
  /** Every paper of the step not filed yet, whoever gives it. */
  missing: readonly DocumentRequirementKey[];
}

/**
 * Ask on WhatsApp for the papers of a step, with one question before it: a message to a customer
 * is not taken back, and goes once a day for each step. It asks for the papers the question names:
 * when others are missing by then, nothing goes and the question names those.
 */
export function AskPapers({
  asked,
  label,
  size,
  variant,
}: {
  asked: PapersAsked;
  /** The button's name where several of them stand on one page; it holds the words on it. */
  label?: string;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const t = useTranslations('projects.ask');
  const common = useTranslations('common');
  const goBack = useTranslations('projects')('goBack');
  const button = useTranslations('projects.waiting.button')('ask');
  const docs = useTranslations('documents.requirement');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const act = useAct(askForDocuments);
  const named = (keys: readonly DocumentRequirementKey[]) =>
    keys.map((key) => docs(key)).join(', ');
  const { seen, changed, otherFailure } = useAsRead(
    { requirementKeys: [...asked.missing] },
    act.failure,
    { requirementKeys: { label: t('missing'), show: named } },
  );
  const ofCustomer = (customers: boolean) =>
    named(seen.requirementKeys.filter((key) => (PAPER_GIVERS[key] === 'customer') === customers));
  const [papers, notAsked] = [ofCustomer(true), ofCustomer(false)];
  const name = asked.customer ?? t('customer');

  function close() {
    setOpen(false);
    // The page behind it shows the papers it told of.
    if (changed !== undefined) router.refresh();
  }

  return (
    <>
      <Button
        size={size}
        variant={variant}
        aria-label={label}
        onClick={() => {
          setOpen(true);
        }}
      >
        {button}
      </Button>
      <Question
        open={open}
        onOpenChange={close}
        title={t('title', { name })}
        detail={[
          papers === '' ? t('noneOfTheirs') : t('detail', { name, papers }),
          notAsked === '' ? undefined : t('notAsked', { papers: notAsked }),
        ]
          .filter((words) => words !== undefined)
          .join(' ')}
        confirmLabel={t('confirm')}
        keepLabel={goBack}
        pending={act.pending}
        error={otherFailure === undefined ? undefined : act.problem}
        changed={changed}
        failed={common('openFailed')}
        onConfirm={() => {
          act.run(
            {
              entityId: asked.entityId,
              projectId: asked.projectId,
              stepKey: asked.stepKey,
              seen,
            },
            () => {
              setOpen(false);
              toast.success(t('done'));
              router.refresh();
            },
          );
        }}
      />
    </>
  );
}
