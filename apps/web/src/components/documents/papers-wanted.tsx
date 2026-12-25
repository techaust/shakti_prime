'use client';

import type { ProjectPapersDto } from '@shakti/contracts';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { PAPER_GIVERS } from '../../screens/document-values';
import { formatDate } from '../../screens/format';
import { papersWanted } from '../../screens/papers';
import { AskPapers } from '../projects/ask-papers';
import { useDocumentNames } from './document-names';

/**
 * What a customer's project still needs, above their papers, with the button that asks them for it on
 * WhatsApp (docs/runs/phase7/vs-customers.md, point 13): only for a person who writes the project,
 * since nobody else may ask. A step already asked for today says so, without a button, and so does
 * one whose papers the customer does not give.
 */
export function PapersWanted({
  papers,
  projectNo,
  name,
}: {
  papers: ProjectPapersDto;
  projectNo: string;
  /** Whom the message goes to. */
  name: string;
}) {
  const t = useTranslations('customerPage.papers');
  const words = useTranslations('projects.papers');
  const outcomes = useTranslations('documents.ask.outcome');
  const { stepName, requirementName } = useDocumentNames();
  const step = papersWanted(papers);
  if (step === undefined) return null;
  const { ask, missing, stepKey } = step;
  const mayAsk =
    ask?.askedToday !== true && missing.some((key) => PAPER_GIVERS[key] === 'customer');
  return (
    <WaitBand
      tone={mayAsk ? 'you' : 'others'}
      title={t('missing', { count: missing.length, number: projectNo })}
      detail={[
        t('detail', {
          papers: new Intl.ListFormat('en-IN').format(missing.map(requirementName)),
          step: stepName(stepKey),
        }),
        ...(ask === undefined
          ? []
          : [
              words('asked', { date: formatDate(ask.askedAt) }),
              outcomes(ask.outcome ?? 'sending'),
              ...(ask.askedToday ? [words('askTomorrow')] : []),
            ]),
      ].join(' ')}
      {...(mayAsk
        ? {
            action: (
              <AskPapers
                variant="secondary"
                asked={{
                  entityId: papers.entityId,
                  projectId: papers.projectId,
                  stepKey,
                  customer: name,
                  missing,
                }}
              />
            ),
          }
        : {})}
    />
  );
}
