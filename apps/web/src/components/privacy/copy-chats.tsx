'use client';

import type { PrivacyCopyChatDto, PrivacyCopyChoice, PrivacyRequestDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { choosePrivacyCopyChat } from '../../actions/privacy';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { ItemAbout, ItemWords } from './item-parts';
import { useItemText } from './use-item-text';

/** One chat, with whose it is: saved as it is pressed, and put back when it could not be. */
function Chat({
  chat,
  request,
  companies,
}: {
  chat: PrivacyCopyChatDto;
  request: PrivacyRequestDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy.copy.chats');
  const words = useItemText();
  const router = useRouter();
  const { run, pending, failure } = useCommand(choosePrivacyCopyChat);
  const [choice, setChoice] = useState(chat.choice);
  const what = [formatDate(chat.at), chat.text?.slice(0, 80)].filter((x) => x).join(', ');
  return (
    <li className="border-border flex flex-wrap items-start gap-x-4 gap-y-2 border-b py-3 last:border-b-0">
      <div className="flex min-w-0 grow basis-72 flex-col gap-1">
        <ItemAbout item={chat} entityId={request.entityId} companies={companies} />
        {chat.closed === null ? (
          <ItemWords item={chat} />
        ) : (
          <p className="text-sm">{t('hidden')}</p>
        )}
      </div>
      {request.state === 'in_progress' && chat.closed === null ? (
        <RadioField<PrivacyCopyChoice>
          legend={t('legend', { what })}
          legendHidden
          name={`copy-chat-${chat.recordId}`}
          look="chips"
          value={choice ?? undefined}
          // One at a time, so that what is shown is what was saved last.
          onValueChange={(next) => {
            const was = choice;
            if (next === was || pending) return;
            setChoice(next);
            run(
              {
                entityId: request.entityId,
                requestId: request.id,
                threadId: chat.recordId,
                choice: next,
              },
              () => undefined,
              {
                onFailed: ({ error }) => {
                  setChoice(was);
                  // Only a chat the case no longer asks about makes this list wrong.
                  if (error === 'privacy_item_missing') router.refresh();
                },
              },
            );
          }}
          options={[
            { value: 'theirs', label: words.choice('theirs') },
            { value: 'not_theirs', label: words.choice('not_theirs') },
          ]}
        />
      ) : (
        <StatusBadge tone="neutral">
          {choice === null ? t('notChosen') : words.choice(choice)}
        </StatusBadge>
      )}
      {failure === undefined ? null : (
        <div className="basis-full">
          <FailureMessage failure={failure} />
        </div>
      )}
    </li>
  );
}

/**
 * The chats an access case's copy leaves out until whoever handles it says that they are the
 * person's: on no customer, and on a number somebody else has too. Nothing when there is none.
 */
export function CopyChats({
  request,
  chats,
  companies,
}: {
  request: PrivacyRequestDto;
  chats: readonly PrivacyCopyChatDto[];
  /** The viewer's companies by name. */
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy.copy.chats');
  if (chats.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="case-copy-chats">
      <h3 id="case-copy-chats" className="font-medium">
        {t('title')}
      </h3>
      <p className="text-sm">{t(request.state === 'in_progress' ? 'intro' : 'answered')}</p>
      <ul aria-labelledby="case-copy-chats" className="flex flex-col">
        {chats.map((chat) => (
          // A message since asks again: the chat is then drawn anew.
          <Chat
            key={`${chat.recordId}:${chat.at}`}
            chat={chat}
            request={request}
            companies={companies}
          />
        ))}
      </ul>
    </section>
  );
}
