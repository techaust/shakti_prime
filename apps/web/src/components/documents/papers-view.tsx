import type { DocumentFlow, DocumentRequirementDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { DOCUMENT_STEP_KEYS } from '../../screens/document-values';
import { papersOfStep } from '../../screens/papers';
import { settingHref } from '../../screens/setting-address';
import { listed } from '../../screens/settings-words';
import { PageLink } from '../settings-work/page-link';
import { PaperMore } from './paper-more';

/** Where one paper of a step is changed. */
export const paperHref = (p: DocumentRequirementDto) =>
  settingHref('/settings/document-requirements/edit', {
    company: p.entityId,
    flow: p.flow,
    step: p.stepKey,
    paper: p.requirementKey,
  });

/** The papers of one kind of installation, under the step that waits for each. */
export function PapersOfFlow({
  flow,
  papers,
}: {
  flow: DocumentFlow;
  papers: readonly DocumentRequirementDto[];
}) {
  const t = useTranslations('documents.settings');
  const docs = useTranslations('documents');
  const steps = DOCUMENT_STEP_KEYS[flow].map((key) => ({
    key,
    name: docs(`step.${key}`),
    rows: papersOfStep(papers, flow, key),
  }));
  const bare = steps.filter((s) => s.rows.length === 0).map((s) => s.name);
  return (
    <>
      {steps
        .filter((s) => s.rows.length > 0)
        .map(({ key, name, rows }) => (
          <Section key={key} title={name}>
            <PlainTable<DocumentRequirementDto>
              caption={t('papersOf', { step: name })}
              rows={rows}
              rowKey={(p) => p.id}
              columns={[
                {
                  id: 'paper',
                  header: t('paper'),
                  primary: true,
                  cell: (p) => (
                    <PageLink
                      href={paperHref(p)}
                      className="hover:text-accent-text max-md:min-h-control-phone inline-flex max-md:-mt-2.75 max-md:-mb-1.5 items-center font-medium break-words underline-offset-4 hover:underline @2xl:w-48"
                    >
                      {docs(`requirement.${p.requirementKey}`)}
                    </PageLink>
                  ),
                },
                {
                  id: 'takes',
                  header: t('takes'),
                  cell: (p) => (
                    <span className="text-text-muted block @2xl:w-48">
                      {listed(
                        p.acceptedKinds.map((k) => docs(`kind.${k}`)),
                        'disjunction',
                      )}
                    </span>
                  ),
                },
                {
                  id: 'rule',
                  header: t('rule'),
                  cell: (p) => (
                    <span className="block @2xl:w-32">
                      <StatusBadge
                        className="h-auto min-h-5 whitespace-normal"
                        tone={p.active && p.mandatory ? 'info' : 'neutral'}
                      >
                        {t(!p.active ? 'off' : p.mandatory ? 'mandatory' : 'optional')}
                      </StatusBadge>
                    </span>
                  ),
                },
              ]}
              actions={{
                label: t('more'),
                cell: (p) => (
                  <PaperMore
                    papers={rows}
                    index={rows.indexOf(p)}
                    name={docs(`requirement.${p.requirementKey}`)}
                    editHref={paperHref(p)}
                  />
                ),
              }}
            />
          </Section>
        ))}
      {bare.length === 0 ? null : (
        <p className="text-text-muted">
          {t('bareSteps', { count: bare.length, steps: listed(bare) })}
        </p>
      )}
    </>
  );
}
