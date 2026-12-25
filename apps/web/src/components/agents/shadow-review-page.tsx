import { getTranslations } from 'next-intl/server';
import { conciergeSample } from '../../actions/concierge';
import { orchestratorSample, sizingSample } from '../../actions/agent-runs';
import { copilotSample } from '../../actions/copilot';
import { navRequires } from '../../nav';
import { companyNames, screenAccess } from '../../screens/access';
import { assistantHref } from '../../screens/assistants';
import { firstFailure } from '../../screens/result';
import { sampleQuery, type SampleAgent } from '../../screens/shadow-report';
import { FailedRead } from '../integrations/failed-read';
import { Page } from '../shell/page';
import { PrintButton } from './print-button';
import { PrintSheet } from './print-sheet';
import { ShadowReviewSheet } from './shadow-review-sheet';

/** Each agent's page title. */
export const REVIEW_TITLE = {
  concierge: 'review.conciergeTitle',
  copilot: 'review.copilotTitle',
  sizing: 'review.sizingTitle',
  orchestrator: 'review.orchestratorTitle',
} as const satisfies Record<SampleAgent, string>;

const REVIEW_INTRO = {
  concierge: 'review.conciergeIntro',
  copilot: 'review.copilotIntro',
  sizing: 'review.sizingIntro',
  orchestrator: 'review.orchestratorIntro',
} as const satisfies Record<SampleAgent, string>;

/** The assistant whose record each sample is taken from. */
const ASSISTANT = {
  concierge: 'agent:concierge',
  copilot: 'agent:copilot',
  sizing: 'agent:sizing',
  orchestrator: 'agent:orchestrator',
} as const satisfies Record<SampleAgent, string>;

/**
 * Settings › Assistants › one assistant's record › Look at a few (the G2 shadow review pack,
 * docs/03-roadmap-appendix/phase2.md §8.1): the company and period the address names (the report's
 * own, from its link), else the viewer's company and the last 30 days. Opened, as Admin › Agents
 * is, with either agent control; the read checks it again. Printed, it is the sheet alone, light.
 */
export async function ShadowReviewPage({
  agent,
  searchParams,
}: {
  agent: SampleAgent;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, activeEntityId } = await screenAccess(navRequires('admin-agents'));
  const t = await getTranslations('agents.shadowPack');
  const companies = companyNames(access);
  const query = sampleQuery(
    await searchParams,
    access.entities.map((e) => e.entityId),
    activeEntityId ?? access.entities[0]?.entityId,
    new Date(),
  );
  const { entityId } = query;
  const read = {
    concierge: conciergeSample,
    copilot: copilotSample,
    sizing: sizingSample,
    orchestrator: orchestratorSample,
  }[agent];
  const sample =
    entityId === undefined ? undefined : await read({ entityId, from: query.from, to: query.to });
  return (
    <PrintSheet>
      <Page
        title={t(REVIEW_TITLE[agent])}
        description={t(REVIEW_INTRO[agent])}
        back={{
          href: assistantHref(ASSISTANT[agent], {
            view: 'record',
            company: entityId,
            from: query.from,
            to: query.to,
          }),
          label: t('review.back'),
        }}
        secondary={<PrintButton label={t('review.print')} />}
      >
        {sample === undefined || entityId === undefined ? null : sample.ok ? (
          <ShadowReviewSheet
            sample={sample.data}
            companyName={companies[entityId] ?? ''}
            replies={agent === 'concierge'}
          />
        ) : (
          <FailedRead failure={firstFailure(sample)} />
        )}
      </Page>
    </PrintSheet>
  );
}
