'use client';

import { Button, Field, Input } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

/** A value to type into another computer, in a box that cannot be changed, with its Copy button. */
export function CopyBox({ label, value }: { label: string; value: string }) {
  const t = useTranslations('tallyConnectors.setup');
  const id = useId();
  const [result, setResult] = useState<'copied' | 'copyFailed'>();
  return (
    <Field
      id={id}
      label={label}
      helper={<span role="status">{result === undefined ? null : t(result)}</span>}
      actions={
        <Button
          variant="secondary"
          aria-label={t('copyLabel', { what: label })}
          onClick={() => {
            navigator.clipboard.writeText(value).then(
              () => {
                setResult('copied');
              },
              () => {
                setResult('copyFailed');
              },
            );
          }}
        >
          {t('copy')}
        </Button>
      }
    >
      <Input
        readOnly
        data-dynamic
        value={value}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        onFocus={(e) => {
          e.currentTarget.select();
        }}
      />
    </Field>
  );
}
