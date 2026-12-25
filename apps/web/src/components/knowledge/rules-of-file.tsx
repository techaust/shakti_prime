'use client';

import type { RulesFromFileDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ruleHref } from '../../screens/knowledge';

/** The rules a file gave, each opening in the Playbook. */
export function RulesOfFile({ rules }: { rules: RulesFromFileDto }) {
  const t = useTranslations('knowledge.file.rules');
  const playbook = useTranslations('playbook');
  return (
    <div className="flex flex-col gap-3">
      {rules.rules.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.rules.map((rule) => (
            <li key={rule.id} className="flex flex-col gap-0.5">
              <Link
                href={ruleHref(rule.id)}
                className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start break-words underline-offset-4 hover:underline"
              >
                {rule.title}
              </Link>
              <span className="text-text-muted text-body-dense">
                {playbook(`state.${rule.state}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rules.more ? (
        <p className="text-text-muted">{t('more', { count: rules.rules.length })}</p>
      ) : null}
      <Button asChild variant="secondary" size="sm" className="self-start">
        <Link href="/knowledge/playbook">{t('openPlaybook')}</Link>
      </Button>
    </div>
  );
}
