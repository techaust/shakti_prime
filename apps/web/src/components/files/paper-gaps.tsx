'use client';

import type { PaperGapsDto, PaperGapsInput } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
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
  // The band sets its second words in a paragraph, so the list is made of lines and not of <ul>.
  return (
    <div role="note">
      <NoticeBand
        tone="plain"
        title={t('intro', { paper })}
        detail={
          <>
            <span role="list" className="block">
              {gaps.map(({ place, names }) => (
                <span key={place} role="listitem" className="block break-words">
                  {t(`places.${place}`, { names: list.format(names) })}
                </span>
              ))}
            </span>
            <span className="mt-1 block">{t('next')}</span>
          </>
        }
      />
    </div>
  );
}
