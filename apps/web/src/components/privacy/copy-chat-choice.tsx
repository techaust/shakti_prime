'use client';

import type { PrivacyCopyChoice } from '@shakti/contracts';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { choosePrivacyCopyChat } from '../../actions/privacy';
import { onDemand } from '../companies/on-demand';
import { FailureLater } from '../screens/failure-later';
import { useCommand } from '../screens/use-command';

const CopyChatChanged = onDemand(
  () => import('./copy-chat-changed').then((m) => m.CopyChatChanged),
  ({ openAgain }) => {
    openAgain();
  },
);

/** Whose one chat is: saved as it is pressed, and put back when it could not be. */
export function CopyChatChoice({
  entityId,
  requestId,
  threadId,
  what,
  at,
  saved,
}: {
  entityId: number;
  requestId: string;
  threadId: string;
  /** The chat's day and first words, for a screen reader. */
  what: string;
  /** When its last message came, as the page shows it. */
  at: string;
  saved: PrivacyCopyChoice | null;
}) {
  const t = useTranslations('privacy.copy.chats');
  const choices = useTranslations('activity.values.privacyItemChoice');
  const router = useRouter();
  const { run, pending, failure } = useCommand(choosePrivacyCopyChat);
  const [choice, setChoice] = useState(saved);
  return (
    <>
      <RadioField<PrivacyCopyChoice>
        legend={t('legend', { what })}
        legendHidden
        name={`copy-chat-${threadId}`}
        look="chips"
        value={choice ?? undefined}
        // One at a time, so that what is shown is what was saved last.
        onValueChange={(next) => {
          const was = choice;
          if (next === was || pending) return;
          setChoice(next);
          run({ entityId, requestId, threadId, choice: next, seen: { at } }, () => undefined, {
            onFailed: ({ error }) => {
              setChoice(was);
              // Only a chat the case no longer asks about makes this list wrong.
              if (error === 'privacy_item_missing') router.refresh();
            },
          });
        }}
        options={[
          { value: 'theirs', label: choices('theirs') },
          { value: 'not_theirs', label: choices('not_theirs') },
        ]}
      />
      {failure === undefined ? null : (
        <div className="basis-full">
          {failure.asRead === undefined ? (
            <FailureLater failure={failure} />
          ) : (
            <CopyChatChanged
              page={{ at }}
              failure={failure}
              openAgain={() => {
                router.refresh();
              }}
            />
          )}
        </div>
      )}
    </>
  );
}
