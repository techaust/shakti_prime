import type { PrivacyCopyChatDto, PrivacyRequestDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { CopyChatChoice } from './copy-chat-choice-later';
import { ItemAbout, ItemWords } from './item-parts';
import { useItemText } from './use-item-text';

/** One chat: what it is, its last words, and whose it is. Only the choice runs in the browser. */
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
        <CopyChatChoice
          entityId={request.entityId}
          requestId={request.id}
          threadId={chat.recordId}
          what={[formatDate(chat.at), chat.text?.slice(0, 80)].filter((x) => x).join(', ')}
          at={chat.at}
          saved={chat.choice}
        />
      ) : (
        <StatusBadge tone="neutral">
          {chat.choice === null ? t('notChosen') : words.choice(chat.choice)}
        </StatusBadge>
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
