'use client';

import type { ItemDetailDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps } from 'react';
import { archiveItem, archiveKit } from '../../actions/catalogue';
import { useCommand } from '../screens/use-command';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { PageMore } from '../shell/page-more';

/** The curve's form, fetched when it is first opened. */
const CurveFormDialog = dynamic(() => import('./curve-form').then((m) => m.CurveFormDialog));

/** What an item's page offers beside its buttons: its curve, for a pump, and to stop selling it. */
export function ItemMore({ item }: { item: ItemDetailDto }) {
  const t = useTranslations('catalogue');
  const router = useRouter();
  const [open, setOpen] = useState<'curve' | 'stop' | undefined>();
  const stop = useCommand(archiveItem, item.id);
  const label = t('moreFor', { name: item.name });
  return (
    <>
      <PageMore
        label={label}
        items={[
          ...(item.category === 'pump'
            ? [
                {
                  id: 'curve',
                  label: t('item.editCurve'),
                  onSelect: () => {
                    setOpen('curve');
                  },
                },
              ]
            : []),
          {
            id: 'stop',
            label: t('item.archive'),
            serious: true,
            onSelect: () => {
              setOpen('stop');
            },
          },
        ]}
      />
      {open === 'curve' ? (
        <CurveFormDialog
          item={item}
          returnFocusTo={moreButton(label)}
          onClose={() => {
            setOpen(undefined);
          }}
          onSaved={() => {
            setOpen(undefined);
            router.refresh();
          }}
        />
      ) : null}
      <StopSelling
        words="archiveItem"
        name={item.name}
        open={open === 'stop'}
        returnFocusTo={moreButton(label)}
        stop={stop}
        onOpenChange={(asking) => {
          setOpen(asking ? 'stop' : undefined);
        }}
        run={(done) => {
          stop.run({ itemId: item.id }, done);
        }}
      />
    </>
  );
}

/**
 * An item an undone import took out of sale comes back with the next file that names it: its page
 * says so, and whoever keeps the catalogue may keep it out.
 */
export function ItemUndone({ item, mayKeepOut }: { item: ItemDetailDto; mayKeepOut: boolean }) {
  const t = useTranslations('catalogue');
  const [asking, setAsking] = useState(false);
  const [kept, setKept] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const stop = useCommand(archiveItem, item.id);
  if (!mayKeepOut || !item.takenOutByUndo || kept) return null;
  return (
    <>
      <NoticeBand
        tone="plain"
        title={t('item.undoneNote')}
        action={
          <Button
            ref={button}
            variant="secondary"
            size="sm"
            onClick={() => {
              setAsking(true);
            }}
          >
            {t('keepOut.submit')}
          </Button>
        }
      />
      <StopSelling
        words="keepOut"
        name={item.name}
        open={asking}
        returnFocusTo={() => [button.current]}
        stop={stop}
        onOpenChange={setAsking}
        run={(done) => {
          stop.run({ itemId: item.id }, () => {
            done();
            setKept(true);
          });
        }}
      />
    </>
  );
}

/** What a kit's page offers beside its buttons: to stop selling it. */
export function KitMore({ kit }: { kit: { id: string; name: string } }) {
  const t = useTranslations('catalogue');
  const [asking, setAsking] = useState(false);
  const stop = useCommand(archiveKit, kit.id);
  const label = t('moreFor', { name: kit.name });
  return (
    <>
      <PageMore
        label={label}
        items={[
          {
            id: 'stop',
            label: t('kit.archive'),
            serious: true,
            onSelect: () => {
              setAsking(true);
            },
          },
        ]}
      />
      <StopSelling
        words="archiveKit"
        name={kit.name}
        open={asking}
        returnFocusTo={moreButton(label)}
        stop={stop}
        onOpenChange={setAsking}
        run={(done) => {
          stop.run({ kitId: kit.id }, done);
        }}
      />
    </>
  );
}

/** The question before an item or a kit is no longer sold, which no button takes back. */
function StopSelling({
  words,
  name,
  open,
  returnFocusTo,
  stop: { pending, failure },
  onOpenChange,
  run,
}: {
  words: 'archiveItem' | 'archiveKit' | 'keepOut';
  name: string;
  open: boolean;
  returnFocusTo: NonNullable<ComponentProps<typeof Question>['returnFocusTo']>;
  stop: Pick<ReturnType<typeof useCommand>, 'pending' | 'failure'>;
  onOpenChange: (open: boolean) => void;
  run: (done: () => void) => void;
}) {
  const t = useTranslations(`catalogue.${words}`);
  const shell = useTranslations('shell');
  const refusal = useRefusal(failure);
  const router = useRouter();
  return (
    <Question
      open={open}
      onOpenChange={onOpenChange}
      title={t('title', { name })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      serious
      pending={pending}
      error={refusal}
      failed={shell('moreFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run(() => {
          onOpenChange(false);
          toast.success(t('done', { name }));
          router.refresh();
        });
      }}
    />
  );
}
