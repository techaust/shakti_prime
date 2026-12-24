import { useState, type ReactNode } from 'react';
import { Question } from '../components/ui';
import { t } from '../i18n';

/** A question before a photo is taken off; `ask` opens it with what is lost by it. */
export function useRemovePhoto(): {
  ask: (remove: () => void, detail?: string) => void;
  question: ReactNode;
} {
  const [asked, setAsked] = useState<{ remove: () => void; detail: string } | undefined>(undefined);
  const close = () => {
    setAsked(undefined);
  };
  return {
    ask: (remove, detail = t('photos.askRemoveWhy')) => {
      setAsked({ remove, detail });
    },
    question: (
      <Question
        open={asked !== undefined}
        title={t('photos.askRemoveTitle')}
        detail={asked?.detail ?? ''}
        confirmLabel={t('photos.removeYes')}
        keepLabel={t('photos.removeNo')}
        serious
        onConfirm={() => {
          asked?.remove();
          close();
        }}
        onClose={close}
      />
    ),
  };
}
