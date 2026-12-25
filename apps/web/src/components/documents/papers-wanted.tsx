'use client';

import type { ProjectDocumentAsksDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { askForDocuments } from '../../actions/document-collection';
import { formatDateTime } from '../../screens/format';
import { papersWanted } from '../../screens/papers';
import { useFailureSentence } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useDocumentNames } from './document-names';

/**
 * What a customer's project waits for from them, above their papers, with the button that asks for
 * it on WhatsApp (docs/runs/phase7/vs-customers.md, point 13): only for a person who writes the
 * project, since nobody else may ask. A step already asked for today says when, without a button.
 */
export function PapersWanted({
  asks,
  projectNo,
  name,
  now,
}: {
  asks: ProjectDocumentAsksDto;
  projectNo: string;
  /** Whom the message goes to. */
  name: string;
  /** When the page was read, for what was asked today. */
  now: string;
}) {
  const t = useTranslations('customerPage.papers');
  const words = useTranslations('documents.ask');
  const common = useTranslations('common');
  const router = useRouter();
  const { stepName, requirementName } = useDocumentNames();
  const [asking, setAsking] = useState(false);
  const ask = useCommand(askForDocuments);
  const error = useFailureSentence(ask.failure);
  const step = papersWanted(asks, now);
  if (step === undefined) return null;
  const { lastAsk } = step;
  const papers = new Intl.ListFormat('en-IN').format(step.missing.map(requirementName));
  return (
    <>
      <WaitBand
        tone={step.askedToday ? 'others' : 'you'}
        title={t('missing', { count: step.missing.length, number: projectNo })}
        detail={
          <>
            {t('detail', { papers, step: stepName(step.stepKey) })}{' '}
            {lastAsk === null
              ? words('notAsked')
              : `${words('asked', { at: formatDateTime(lastAsk.requestedAt) })} ${words(
                  `outcome.${lastAsk.sendOutcome ?? 'sending'}`,
                )}`}
          </>
        }
        {...(step.askedToday
          ? {}
          : {
              action: (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAsking(true);
                  }}
                >
                  {words('askButton')}
                </Button>
              ),
            })}
      />
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('askTitle', { name })}
        detail={t('askDetail', { papers })}
        confirmLabel={words('askButton')}
        keepLabel={t('notNow')}
        pending={ask.pending}
        error={error}
        onConfirm={() => {
          const { entityId, projectId } = asks;
          ask.run({ entityId, projectId, stepKey: step.stepKey }, () => {
            setAsking(false);
            toast.success(words('askedToast'));
            router.refresh();
          });
        }}
        failed={common('openFailed')}
      />
    </>
  );
}
