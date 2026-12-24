'use client';

import type { PaperGapsDto, PaperGapsInput } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { paperGaps } from '../../actions/paper-gaps';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/**
 * What a paper would print without, shown beside the button that makes it: each detail not recorded
 * yet, by the screen it is recorded on. Nothing shows when the records are complete, and the paper
 * can be made all the same. `version` asks again when the records may have changed. A person who may
 * make a paper but not open it is told nothing, since they could not see what it lacks.
 */
export function PaperGaps({ paper, version = '' }: { paper: PaperGapsInput; version?: string }) {
  const [answer, setAnswer] = useState<PaperGapsDto | undefined>();
  const { load, failure } = useQuery<PaperGapsDto>();
  const asked = JSON.stringify(paper);

  useEffect(() => {
    load(() => paperGaps(JSON.parse(asked)), setAnswer);
  }, [load, asked, version]);

  if (failure !== undefined) {
    return failure.error === 'forbidden' ? null : <FailureMessage failure={failure} />;
  }
  return answer === undefined ? null : <MissingDetails paper={paper.paper} gaps={answer.gaps} />;
}

/** The missing details as sentences, one for each screen they are recorded on; nothing for none. */
export function MissingDetails({
  paper,
  gaps,
}: {
  paper: PaperGapsInput['paper'];
  gaps: PaperGapsDto['gaps'];
}) {
  const t = useTranslations('paperGaps');
  if (gaps.length === 0) return null;
  const list = new Intl.ListFormat('en-IN', { type: 'conjunction' });
  return (
    <div
      role="note"
      className="border-border bg-surface-2 flex flex-col gap-1 rounded-md border p-3 text-sm"
    >
      <p>{t('intro', { paper })}</p>
      <ul className="list-disc pl-5">
        {gaps.map(({ place, names }) => (
          <li key={place} className="break-words">
            {t(`places.${place}`, { names: list.format(names) })}
          </li>
        ))}
      </ul>
      <p>{t('next')}</p>
    </div>
  );
}
