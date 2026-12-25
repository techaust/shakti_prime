'use client';

import { Button, toast } from '@shakti/ui';
import { TryAgainIcon } from '@shakti/ui/icons';
import { MoreMenu } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useTransition } from 'react';
import { replayDeadLetter } from '../../actions/admin';
import { recheckFiles } from '../../actions/files';
import { deliveryCheck, processWebhookAgain, runDeliveryCheck } from '../../actions/integrations';
import type { ActionResult } from '../../actions/result';
import { useSayError } from '../../i18n/use-error-words';
import { CHECK_POLL_MS, CHECK_POLL_TRIES } from '../../screens/integrations';
import { FailureMessage } from '../screens/failure';
import { answerLost, settle } from '../screens/settle';
import { useCommand, useSentWith } from '../screens/use-command';
import { useReadAgain } from './use-read-again';

/** Reads the page anew, so its answer is of now. */
export function CheckAgain() {
  const t = useTranslations('systems.connections');
  const readAgain = useReadAgain();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      pending={pending}
      onClick={() => {
        startTransition(() => {
          readAgain();
        });
      }}
    >
      <TryAgainIcon aria-hidden />
      {t('checkAgain')}
    </Button>
  );
}

/**
 * One press for every message or update a row names, each a command of its own with a key of its
 * own, so that a second press after a lost answer acts once on each. One that is refused does not
 * hold back the others; the row then says why, and the page says what is left.
 */
function EachAgain({
  ids,
  act,
  label,
  first,
  children,
  done,
}: {
  ids: readonly string[];
  act: (id: string, sentWith: unknown) => Promise<ActionResult<unknown>>;
  label?: string;
  /** The page's main button: the first thing to do. */
  first: boolean;
  children: string;
  done: string;
}) {
  const router = useRouter();
  const keys = useRef(new Map<string, string>());
  const sentWith = useSentWith();
  const each = useCommand(async (all: readonly string[]): Promise<ActionResult<null>> => {
    let refused: ActionResult<null> | undefined;
    for (const id of all) {
      const key = keys.current.get(id) ?? crypto.randomUUID();
      keys.current.set(id, key);
      const result = await settle(() => act(id, sentWith(key)));
      if (!result.ok) refused ??= result;
    }
    return refused ?? { ok: true, data: null };
  });
  return (
    <span className="flex flex-col items-end gap-1 max-md:items-stretch">
      <Button
        variant={first ? 'primary' : 'secondary'}
        aria-label={label}
        pending={each.pending}
        onClick={() => {
          each.run(
            ids,
            () => {
              toast.success(done);
              router.refresh();
            },
            {
              // One whose answer never came leaves the page as it is: it could not be read either.
              onFailed: (failure) => {
                if (!answerLost(failure)) router.refresh();
              },
            },
          );
        }}
      >
        {children}
      </Button>
      <FailureMessage failure={each.failure} />
    </span>
  );
}

/** Handles the messages another system sent, which failed, again. */
export function ProcessAgain({
  ids,
  label,
  first,
}: {
  ids: readonly string[];
  label: string;
  first: boolean;
}) {
  const t = useTranslations('integrations.webhooks');
  return (
    <EachAgain
      ids={ids}
      label={label}
      first={first}
      done={t('processing')}
      act={(inboxId, key) => processWebhookAgain({ inboxId }, key)}
    >
      {t('processAgain')}
    </EachAgain>
  );
}

/** Sends the updates that were held back again. */
export function SendHeldAgain({ ids, first }: { ids: readonly string[]; first: boolean }) {
  const t = useTranslations('integrations.held');
  return (
    <EachAgain
      ids={ids}
      first={first}
      done={t('sent')}
      act={(eventId, key) => replayDeadLetter({ eventId }, key)}
    >
      {t('sendAgain')}
    </EachAgain>
  );
}

/** Sends one update through the system and waits until it lands, or for as long as the page asks. */
async function timeOne(sentWith: unknown) {
  const started = await settle(() => runDeliveryCheck({}, sentWith));
  if (!started.ok) return started;
  let check = started.data;
  for (let i = 0; i < CHECK_POLL_TRIES && check.state === 'waiting'; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, CHECK_POLL_MS));
    const { probeId, requestedAt } = check;
    const asked = await settle(() => deliveryCheck({ probeId, requestedAt }));
    if (asked.ok) check = asked.data;
  }
  return { ok: true as const, data: check };
}

/** The rest of what the page does: the two checks, and everything there is to see. */
export function ConnectionsMore() {
  const t = useTranslations('systems.connections');
  const files = useTranslations('integrations.files');
  const shell = useTranslations('shell');
  const router = useRouter();
  const sayError = useSayError();
  const sentWith = useSentWith();
  const [pending, startTransition] = useTransition();
  return (
    <MoreMenu
      label={t('more')}
      failed={shell('moreFailed')}
      linkAs={Link as NonNullable<Parameters<typeof MoreMenu>[0]['linkAs']>}
      items={[
        {
          id: 'time',
          label: t('timeOne'),
          ...(pending ? { unavailableBecause: t('stillChecking') } : {}),
          onSelect: () => {
            toast(t('timing'));
            startTransition(async () => {
              const result = await timeOne(sentWith());
              if (!result.ok) {
                toast.error(sayError(result.error, result.reference));
                if (answerLost(result)) return;
              } else if (result.data.state === 'arrived') {
                toast.success(t('timed', { milliseconds: result.data.milliseconds ?? 0 }));
              } else toast(t('notYet'));
              router.refresh();
            });
          },
        },
        {
          id: 'files',
          label: t('checkFiles'),
          onSelect: () => {
            startTransition(async () => {
              const result = await settle(() => recheckFiles({}, sentWith()));
              if (result.ok) toast.success(files('done', { count: result.data.requeued }));
              else toast.error(sayError(result.error, result.reference));
            });
          },
        },
        { id: 'details', label: t('seeDetails'), href: '/admin/integrations/details' },
      ]}
    />
  );
}
