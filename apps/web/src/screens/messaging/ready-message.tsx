'use client';

import type { ThreadViewDto } from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { SendIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { sendWhatsAppMessage } from '../../actions/messaging';
import { useCommand } from '../../components/screens/use-command';
import { useLeaveGuard } from '../../components/screens/use-leave-guard';
import { NotSent } from './reply-box';

/**
 * A ready message, which WhatsApp has approved, with its blanks: the only thing that may be sent
 * once the customer's last message is more than 24 hours old, which `why` then says.
 */
export function ReadyMessage({
  entityId,
  view,
  onSent,
  onClose,
}: {
  entityId: number;
  view: ThreadViewDto;
  onSent: () => void;
  /** Back to the reply box, while the customer may still be written to freely. */
  onClose?: () => void;
}) {
  const t = useTranslations('messaging.reply');
  const thread = useTranslations('messaging.thread');
  const id = useId();
  const send = useCommand(sendWhatsAppMessage, `send:${view.thread.id}`);
  const [name, setName] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const chosen = view.templates.find((template) => template.name === name);
  const { windowOpen } = view.thread;
  const guard = useLeaveGuard(values.some((value) => value.trim() !== ''));
  return (
    <>
      <form
        noValidate
        aria-label={t('readyLabel')}
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (send.pending || chosen === undefined || values.some((v) => v.trim() === '')) return;
          send.run(
            {
              entityId,
              threadId: view.thread.id,
              kind: 'template',
              templateName: chosen.name,
              params: values,
            },
            () => {
              setValues([]);
              setName('');
              toast.success(thread('sent'));
              onSent();
            },
          );
        }}
        className="md:border-border-strong flex min-w-0 flex-col gap-3 md:rounded-xl md:border md:p-3.5"
      >
        {windowOpen ? null : <p>{t('windowClosed')}</p>}
        {view.templates.length === 0 ? (
          <p className="text-text-muted">{t('noReady')}</p>
        ) : (
          <>
            <Field
              id={`${id}-ready`}
              label={t('ready')}
              error={tried && chosen === undefined ? t('chooseReady') : undefined}
            >
              <Select
                value={name}
                onChange={(event) => {
                  const next = view.templates.find((tpl) => tpl.name === event.target.value);
                  setName(event.target.value);
                  setTried(false);
                  setValues(next === undefined ? [] : next.params.map(() => ''));
                }}
              >
                <option value="" disabled>
                  {t('chooseReady')}
                </option>
                {view.templates.map((template) => (
                  <option key={template.id} value={template.name}>
                    {template.label}
                  </option>
                ))}
              </Select>
            </Field>
            {chosen?.params.map((meaning, index) => (
              <Field
                key={`${chosen.name}-${String(index)}`}
                id={`${id}-value-${String(index)}`}
                label={meaning}
                error={tried && (values[index] ?? '').trim() === '' ? t('fillIn') : undefined}
              >
                <Input
                  maxLength={1024}
                  value={values[index] ?? ''}
                  onChange={(event) => {
                    setValues((all) => all.map((v, i) => (i === index ? event.target.value : v)));
                  }}
                />
              </Field>
            ))}
          </>
        )}
        <NotSent failure={send.failure} />
        <div className="flex flex-wrap justify-end gap-2 max-md:[&>*]:flex-1">
          {onClose === undefined ? null : (
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('writeOwn')}
            </Button>
          )}
          {view.templates.length === 0 ? null : (
            <Button type="submit" pending={send.pending}>
              <SendIcon aria-hidden />
              {thread('send')}
            </Button>
          )}
        </div>
      </form>
      {guard.question}
    </>
  );
}
