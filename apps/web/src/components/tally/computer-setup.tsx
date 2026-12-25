'use client';

import type { TallyConnectorDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  registerTallyConnector,
  rotateTallyConnectorKey,
  type TallyConnectorWithKey,
} from '../../actions/tally';
import { tallyComputers } from '../../actions/tally-computers';
import { momentValues } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { PageLayout } from '../shell/page-layout';
import { CopyBox } from './copy-box';
import { RetireOldKey } from './tally-asks';

const TALLY = '/admin/integrations/tally';
/** How often the page looks for the computer's first sign, and for how long by itself. */
const LOOK_EVERY_MS = 10_000;
const LOOK_FOR_MS = 10 * 60_000;

/**
 * Sets up an office computer, or makes a new key for one that has a key already: its name, then
 * the number and key to type in there, step by step. The key is kept in this page alone and shown
 * once, so leaving asks until the computer has answered or the old key is turned off.
 */
export function ComputerSetup({
  computer,
}: {
  /** The computer that gets a new key; nothing for a new computer. */
  computer?: Pick<TallyConnectorDto, 'id' | 'name' | 'keyHint' | 'nextKeyHint'>;
}) {
  const t = useTranslations('tallyConnectors.setup');
  const common = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState('');
  const [made, setMade] = useState<TallyConnectorWithKey>();
  const [typedIn, setTypedIn] = useState(false);
  const register = useCommand(registerTallyConnector, 'tally:register');
  const rotate = useCommand(rotateTallyConnectorKey, `tally:rotate:${computer?.id ?? ''}`);
  // A key a colleague made meanwhile may be being typed in at the office: a press that did not know
  // of it is told, and takes its place only when pressed again.
  const endsWith = (hint: string | null) => t('endsWith', { hint: hint ?? '' });
  const { seen, changed, otherFailure } = useAsRead(
    { keyHint: computer?.keyHint ?? '', nextKeyHint: computer?.nextKeyHint ?? null },
    rotate.failure,
    {
      keyHint: { label: t('keyNow'), show: endsWith },
      nextKeyHint: { label: t('keyWaiting'), show: endsWith },
    },
  );
  const guard = useLeaveGuard(made === undefined ? name.trim() !== '' : !typedIn);
  const back = { href: TALLY, label: t('back') };
  const leave = () => {
    guard.ask(() => {
      router.push(TALLY);
    });
  };

  if (made === undefined) {
    const pending = register.pending || rotate.pending;
    const submit = (e: SyntheticEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (pending) return;
      if (computer === undefined) register.run({ name: name.trim() }, setMade);
      else rotate.run({ connectorId: computer.id, seen }, setMade);
    };
    return (
      <FormPage
        title={computer === undefined ? t('title') : t('newKeyTitle', { name: computer.name })}
        description={t(computer === undefined ? 'intro' : 'newKeyIntro')}
        back={back}
        changes={0}
        cancel={
          <Button variant="secondary" onClick={leave}>
            {common('cancel')}
          </Button>
        }
        failure={<FailureMessage failure={register.failure ?? otherFailure} />}
        save={
          <Button type="submit" form={`${id}-form`} pending={pending}>
            {t(computer === undefined ? 'makeKey' : 'makeNewKey')}
          </Button>
        }
      >
        <form id={`${id}-form`} onSubmit={submit} noValidate className="flex flex-col gap-4">
          {computer === undefined ? (
            <Field id={`${id}-name`} label={t('name')} helper={t('nameHelper')}>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                required
                maxLength={80}
                autoComplete="off"
              />
            </Field>
          ) : null}
          {changed === undefined ? null : <ChangedFacts {...changed} />}
        </form>
        {guard.question}
      </FormPage>
    );
  }

  const { connector, key } = made;
  const { nextKeyHint } = connector;
  return (
    <PageLayout
      title={
        nextKeyHint === null
          ? t('titleFor', { name: connector.name })
          : t('newKeyTitle', { name: connector.name })
      }
      description={t('intro')}
      back={back}
      width="form"
      secondary={
        <Button variant="secondary" onClick={leave}>
          {t(typedIn ? 'finish' : 'leave')}
        </Button>
      }
    >
      <ol className="flex flex-col gap-6">
        {nextKeyHint === null ? (
          <Step number={1} title={t('install')}>
            <p className="text-text-muted">{t('installDetail')}</p>
          </Step>
        ) : null}
        <Step number={nextKeyHint === null ? 2 : 1} title={t('type')} focus>
          <CopyBox label={t('number')} value={connector.id} />
          <CopyBox label={t('key')} value={key} />
          <p className="text-warning">{t('once')}</p>
        </Step>
        {nextKeyHint === null ? (
          <Step number={3} title={t('wait')}>
            <Answer
              connectorId={connector.id}
              onHeard={() => {
                setTypedIn(true);
              }}
            />
          </Step>
        ) : (
          <Step number={2} title={t('oldKey')}>
            <OldKey
              connector={{ ...connector, nextKeyHint }}
              off={typedIn}
              onOff={() => {
                setTypedIn(true);
              }}
            />
          </Step>
        )}
      </ol>
      {guard.question}
    </PageLayout>
  );
}

function Step({
  number,
  title,
  focus = false,
  children,
}: {
  number: number;
  title: string;
  /** Takes focus as it appears, since the button that brought it has gone. */
  focus?: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  return (
    <li className="flex gap-4">
      <span
        aria-hidden
        className="bg-surface-2 flex size-7 shrink-0 items-center justify-center rounded-full font-semibold"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-body font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </li>
  );
}

/** The old key's end, once the new one is typed in. */
function OldKey({
  connector,
  off,
  onOff,
}: {
  connector: { id: string; name: string; keyHint: string; nextKeyHint: string };
  off: boolean;
  onOff: () => void;
}) {
  const t = useTranslations('tallyConnectors');
  const [open, setOpen] = useState(false);
  if (off) return <p role="status">{t('oldKeyOff')}</p>;
  return (
    <>
      <p className="text-text-muted">{t('setup.oldKeyDetail')}</p>
      <div>
        <Button
          variant="secondary"
          onClick={() => {
            setOpen(true);
          }}
        >
          {t('retire')}
        </Button>
      </div>
      <RetireOldKey connector={connector} open={open} onOpenChange={setOpen} onDone={onOff} />
    </>
  );
}

/**
 * Waits for the computer's first sign: the Tally page's own read every ten seconds for ten
 * minutes, then only when the person asks. A look that fails is not an answer, and the next one
 * comes by itself.
 */
function Answer({ connectorId, onHeard }: { connectorId: string; onHeard: () => void }) {
  const t = useTranslations('tallyConnectors.setup');
  const [heardAt, setHeardAt] = useState<string>();
  const [round, setRound] = useState(0);
  const [waiting, setWaiting] = useState(true);
  const heard = useRef(onHeard);
  useEffect(() => {
    heard.current = onHeard;
  }, [onHeard]);

  useEffect(() => {
    const until = Date.now() + LOOK_FOR_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const look = async () => {
      const read = await settle(() => tallyComputers());
      if (gone) return;
      const at = read.ok
        ? read.data.computers.find((c) => c.connector.id === connectorId)?.connector.lastHeartbeatAt
        : undefined;
      if (at != null) {
        setHeardAt(at);
        heard.current();
      } else if (Date.now() >= until) setWaiting(false);
      else timer = setTimeout(() => void look(), LOOK_EVERY_MS);
    };
    timer = setTimeout(() => void look(), round === 0 ? LOOK_EVERY_MS : 0);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [connectorId, round]);

  return (
    <>
      <p role="status" className="text-text-muted">
        {heardAt !== undefined
          ? t.rich('heard', momentValues(heardAt))
          : t(waiting ? 'waiting' : 'notHeard')}
      </p>
      {heardAt === undefined && !waiting ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setWaiting(true);
              setRound((n) => n + 1);
            }}
          >
            {t('checkAgain')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
