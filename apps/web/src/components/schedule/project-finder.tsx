'use client';

import type { ProjectBoardRowDto } from '@shakti/contracts';
import { Field } from '@shakti/ui';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { loadProjectBoard } from '../../actions/project-board';
import { useSayError } from '../../i18n/use-error-words';
import { bookVisitHref, type VisitPlace } from '../../screens/schedule';
import { useProjectName } from '../projects/project-name';

const FEW = 8;

/** Whom a visit is booked for, when the address does not say: a project going on, by its customer. */
export function ProjectFinder({
  entityId,
  place,
}: {
  entityId: number;
  place: VisitPlace | undefined;
}) {
  const t = useTranslations('schedule.form');
  const sayError = useSayError();
  const again = useTranslations('projects.failed')('retry');
  const nameOf = useProjectName();
  const router = useRouter();
  const [text, setText] = useState('');
  return (
    <div className="max-w-form">
      <Field id="visit-project" label={t('findProject')} helper={t('findHelper')}>
        <SuggestBox<ProjectBoardRowDto>
          text={text}
          onTextChange={setText}
          find={async (q) => {
            const read = await loadProjectBoard({ view: 'going', entityId, q, limit: FEW });
            if (!read.ok) throw new Error(read.error);
            return read.data.rows;
          }}
          itemKey={(row) => row.id}
          item={(row) => (
            <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
              <span className="font-medium">{nameOf(row)}</span>
              <span className="text-text-muted text-body-dense">{row.projectNo}</span>
            </span>
          )}
          onChoose={(row) => {
            setText(nameOf(row));
            router.push(bookVisitHref(entityId, row.id, place));
          }}
          words={{
            list: t('findProject'),
            waiting: t('searching'),
            nothing: t('findEmpty'),
            failed: sayError('internal'),
            again,
            found: (count) => t('foundCount', { count }),
          }}
        />
      </Field>
    </div>
  );
}
