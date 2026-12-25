'use client';

import { Question, type QuestionProps } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';

/**
 * A question of a money screen, as `useAsking` gives it. Once its act was refused because something
 * changed while it stood open, it asks no more: it says what changed, and its one act closes it and
 * reads the page again, so the old sum cannot be sent a second time.
 */
export function AskedQuestion({ moved, ...question }: QuestionProps & { moved: boolean }) {
  const t = useTranslations('moneyChanged');
  const { open, onOpenChange, pending, error, failed } = question;
  if (!moved) return <Question {...question} />;
  return (
    <Question
      {...{ open, onOpenChange, error, failed }}
      {...(pending === undefined ? {} : { pending })}
      title={t('title')}
      detail={t('detail')}
      confirmLabel={t('see')}
      keepLabel={t('close')}
      onConfirm={() => {
        onOpenChange(false);
      }}
    />
  );
}
