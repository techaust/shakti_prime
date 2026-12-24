import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { ChangeIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { callResults } from '../../../../actions/crm-settings';
import { CallResultsTable, ScoreTable } from '../../../../components/pipelines/call-results-view';
import { ChoiceChips } from '../../../../components/settings-work/choice-chips';
import { PageLink } from '../../../../components/settings-work/page-link';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { SharedNote } from '../../../../components/settings-work/shared-note';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { callResultsPlace } from '../../../../screens/call-results';
import { SEGMENTS } from '../../../../screens/contract-values';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const PATH = '/settings/call-results';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-call-results'),
    (await getTranslations('pipelineSettings'))('resultsTitle'),
  );
}

/**
 * Settings › Call results and scores (docs/03-roadmap-appendix/phase1.md §6.6): for every company
 * together or one, and one business line or every one, the list its callers really get and what
 * makes a lead worth calling first. Each is changed on a page of its own.
 */
export default async function CallResultsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-call-results'));
  const place = callResultsPlace(screen, await searchParams);
  const { entityId, segment, companyName, companies, href } = place;
  const t = await getTranslations('pipelineSettings');
  const shared = await getTranslations('settingsWork');
  const lines = await getTranslations('activity.values.segment');
  const read = await callResults({ entityId, segment });
  const mayChange = read.ok && (entityId !== null || read.data.coversAll);
  const line = segment === null ? undefined : lines(segment);

  /** Which list these callers get, when it is not the one set here. */
  const from = () => {
    if (!read.ok) return null;
    const { applied } = read.data;
    if (applied.entityId === entityId && applied.segment === segment) {
      return entityId === null && segment === null ? t('listShared') : t('listOwn');
    }
    if (applied.entityId !== null) return t('listOfCompany', { company: companyName ?? '' });
    const which = applied.segment === null ? 'all' : 'line';
    return entityId === null
      ? t('listSharedForLine', { line: line ?? '' })
      : t(`listFromShared.${which}`, { company: companyName ?? '', line: line ?? '' });
  };

  return (
    <Page
      title={t('resultsTitle')}
      description={t('resultsIntro')}
      width="detail"
      primary={
        mayChange ? (
          <Button asChild>
            <PageLink href={href(`${PATH}/edit`) as Route}>
              <ChangeIcon aria-hidden />
              {t('changeOutcomes')}
            </PageLink>
          </Button>
        ) : null
      }
      tabs={
        <SettingTabs
          label={shared('companies')}
          tabs={[
            { id: null, name: shared('sharedByAll') },
            ...companies.map((c) => ({ id: c.id, name: c.name })),
          ].map((c) => ({
            href: href(PATH, { entityId: c.id }),
            label: c.name,
            current: c.id === entityId,
          }))}
        />
      }
    >
      <ChoiceChips
        legend={shared('line')}
        name="line"
        value={segment ?? 'all'}
        choices={[
          { value: 'all', label: shared('everyLine'), href: href(PATH, { segment: null }) },
          ...SEGMENTS.map((s) => ({ value: s, label: lines(s), href: href(PATH, { segment: s }) })),
        ]}
      />
      {read.ok ? (
        <>
          {mayChange ? null : <SharedNote canChooseAll={canChooseAllCompanies(screen)} />}
          <Section title={t('outcomes')}>
            <p className="text-text-muted max-w-form">{from()}</p>
            <CallResultsTable results={read.data.applied.dispositions} />
          </Section>
          <Section
            title={t('scoring')}
            {...(mayChange && read.data.rules.length > 0
              ? {
                  link: (
                    <PageLink href={href(`${PATH}/score`) as Route}>{t('changeScore')}</PageLink>
                  ),
                }
              : {})}
          >
            <p className="text-text-muted max-w-form">
              {t('scoringIntro', { base: WORKSHOP_DEFAULTS.crm.scoreBase })}
            </p>
            {read.data.rules.length > 0 ? (
              <ScoreTable rules={read.data.rules} sources={read.data.sources} />
            ) : (
              <EmptyState
                title={t('rulesNone')}
                message={t(entityId === null && segment === null ? 'rulesEmpty' : 'rulesOnlyWider')}
                className="py-8"
                action={
                  mayChange ? (
                    <Button asChild variant="secondary">
                      <PageLink href={href(`${PATH}/score`) as Route}>{t('setScore')}</PageLink>
                    </Button>
                  ) : null
                }
              />
            )}
          </Section>
        </>
      ) : (
        <ReadFailed failure={firstFailure(read)} />
      )}
    </Page>
  );
}
