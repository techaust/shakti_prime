import { ASK_QUESTION_MAX } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listAskConversations, readAskConversation } from '../../../actions/ask';
import { AskScreen } from '../../../components/ask/ask-screen';
import { FailureMessage } from '../../../components/screens/failure';
import { DrawnFor } from '../../../components/shell/drawn-for';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { askedConversation, broughtQuestion } from '../../../screens/ask-address';
import { startQuestions } from '../../../screens/ask-start';
import { relatedPages } from '../../../screens/related-pages';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('ask'), (await getTranslations('ask'))('title'));
}

/**
 * Ask (docs/03-roadmap-appendix/phase2.md §6.5, PRD AI-02): the person's own
 * conversations and a question box; each answer shows the records it comes from. The address names
 * the open conversation, read here as its own person's.
 */
export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, can } = await screenAccess(navRequires('ask'));
  const params = await searchParams;
  const asked = askedConversation(params);
  const [page, open] = await Promise.all([
    listAskConversations({}),
    asked === undefined ? undefined : readAskConversation({ conversationId: asked }),
  ]);
  if (!page.ok) {
    return (
      <Page title={(await getTranslations('ask'))('title')} width="detail">
        <FailureMessage failure={firstFailure(page)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <AskScreen
        initial={page.data}
        asked={asked}
        initialOpen={open?.ok === true ? open.data : undefined}
        initialFailure={open === undefined ? undefined : firstFailure(open)}
        companyNames={companyNames(access)}
        brought={broughtQuestion(params, ASK_QUESTION_MAX)}
        start={startQuestions(can)}
        reader={{ playbook: can('knowledge.playbook.draft', 'all') }}
        related={relatedPages(can, 'ask')}
      />
    </DrawnFor>
  );
}
