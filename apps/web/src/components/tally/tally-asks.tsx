'use client';

import type { TallyConnectorDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState, type ComponentType } from 'react';
import {
  retireTallyConnectorKey,
  revokeTallyConnector,
  unmapTallyCompany,
} from '../../actions/tally';
import { AskMore, AskQuestion, type AskedBy, type AskItem } from '../integrations/ask';

const linkForm = () => import('./link-company-dialog').then((m) => m.LinkCompanyDialog);
const readAgainForm = () => import('./read-again-dialog').then((m) => m.ReadAgainDialog);

/**
 * A form that More opens, fetched when it is asked for, so the page ships only what it shows.
 * With no signal the page stays as it is and says so, and the next press tries again.
 */
function Fetched<P extends object>({
  load,
  onFailed,
  props,
}: {
  load: () => Promise<ComponentType<P>>;
  onFailed: () => void;
  props: P;
}) {
  const common = useTranslations('common');
  const [Form, setForm] = useState<ComponentType<P>>();
  const failed = useEffectEvent(() => {
    toast.error(common('openFailed'));
    onFailed();
  });
  useEffect(() => {
    let current = true;
    load().then(
      (part) => {
        if (current) setForm(() => part);
      },
      () => {
        if (current) failed();
      },
    );
    return () => {
      current = false;
    };
  }, [load]);
  return Form === undefined ? null : <Form {...props} />;
}

/** The computers a Tally company can be linked to, and the companies it can be. */
export interface LinkChoices {
  computers: readonly { id: string; name: string }[];
  companies: readonly { id: number; name: string }[];
}

/** The page's own More: link a Tally company, and the versions of the program. */
export function TallyPageMore({
  choices,
  canPublish,
}: {
  choices: LinkChoices;
  canPublish: boolean;
}) {
  const t = useTranslations('tallyConnectors');
  return (
    <AskMore
      label={t('more')}
      items={[
        {
          id: 'link',
          label: t('linkOpen'),
          ...(choices.computers.length === 0 ? { unavailableBecause: t('noComputerYet') } : {}),
          question: (by) =>
            by.open ? (
              <Fetched
                load={linkForm}
                onFailed={() => {
                  by.onOpenChange(false);
                }}
                props={{ ...by, ...choices }}
              />
            ) : null,
        },
        {
          id: 'versions',
          label: t(canPublish ? 'addVersion' : 'seeVersions'),
          href: '/admin/integrations/tally/versions',
        },
      ]}
    />
  );
}

/** More on one computer: its key, and its stop, which cannot be taken back. */
export function ComputerMore({ connector }: { connector: TallyConnectorDto }) {
  const t = useTranslations('tallyConnectors');
  const router = useRouter();
  const { id: connectorId, name, keyHint, nextKeyHint } = connector;
  // Refused, perhaps because a colleague changed it first: the page then shows it as it is.
  const onFailed = () => {
    router.refresh();
  };
  const items: AskItem[] = [
    {
      id: 'rotate',
      label: t('rotate'),
      href: `/admin/integrations/tally/new?computer=${connectorId}`,
    },
    ...(nextKeyHint === null
      ? []
      : [
          {
            id: 'retire',
            label: t('retire'),
            serious: true,
            question: (by: AskedBy) => (
              <RetireOldKey {...by} connector={{ id: connectorId, name, keyHint, nextKeyHint }} />
            ),
          },
        ]),
    {
      id: 'revoke',
      label: t('revoke'),
      serious: true,
      question: (by) => (
        <AskQuestion
          {...by}
          serious
          title={t('revokeTitle', { name })}
          detail={t('revokeBody')}
          confirmLabel={t('revoke')}
          keepLabel={t('keep')}
          action={revokeTallyConnector}
          input={{ connectorId }}
          done={t('revoked', { name })}
          onFailed={onFailed}
        />
      ),
    },
  ];
  return <AskMore label={t('moreFor', { name })} items={items} />;
}

/** Turns the old key off once the new one is typed in. It names both, so another pair is refused. */
export function RetireOldKey({
  connector: { id: connectorId, name, keyHint, nextKeyHint },
  onDone,
  ...by
}: AskedBy & {
  connector: { id: string; name: string; keyHint: string; nextKeyHint: string };
  onDone?: () => void;
}) {
  const t = useTranslations('tallyConnectors');
  const router = useRouter();
  return (
    <AskQuestion
      {...by}
      serious
      title={t('retireTitle')}
      detail={t('retireBody', { name, keyHint, nextKeyHint })}
      confirmLabel={t('retire')}
      keepLabel={t('keepBoth')}
      action={retireTallyConnectorKey}
      input={{ connectorId, keyHint, nextKeyHint }}
      done={t('oldKeyOff')}
      onDone={onDone}
      onFailed={() => {
        router.refresh();
      }}
    />
  );
}

/** More on one linked Tally company. */
export function LinkMore({
  connectorId,
  entityId,
  tallyCompany,
  companyName,
}: {
  connectorId: string;
  entityId: number;
  tallyCompany: string;
  companyName: string;
}) {
  const t = useTranslations('tallyConnectors');
  const router = useRouter();
  const link = { connectorId, entityId, tallyCompany };
  return (
    <AskMore
      label={t('moreForLink', { tally: tallyCompany, company: companyName })}
      items={[
        {
          id: 'again',
          label: t('readAgain.act'),
          // G5: Tally restored from a backup, the company read again (INCIDENTS §40).
          question: (by) =>
            by.open ? (
              <Fetched
                load={readAgainForm}
                onFailed={() => {
                  by.onOpenChange(false);
                }}
                props={{
                  ...link,
                  ...(by.returnFocusTo === undefined ? {} : { returnFocusTo: by.returnFocusTo }),
                  onClose: () => {
                    by.onOpenChange(false);
                  },
                }}
              />
            ) : null,
        },
        {
          id: 'unlink',
          label: t('unlink'),
          serious: true,
          question: (by) => (
            <AskQuestion
              {...by}
              serious
              title={t('unlinkTitle', { tally: tallyCompany })}
              detail={t('unlinkBody', { company: companyName })}
              confirmLabel={t('unlink')}
              keepLabel={t('keepReading')}
              action={unmapTallyCompany}
              input={link}
              done={t('unlinked')}
              onFailed={() => {
                router.refresh();
              }}
            />
          ),
        },
      ]}
    />
  );
}
