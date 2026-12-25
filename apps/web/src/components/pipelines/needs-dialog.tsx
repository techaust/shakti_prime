'use client';

import type { StageExitField } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type ReturnFocusTo,
} from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { RECORDED_STAGE_EXIT_FIELDS } from '../../screens/contract-values';

/**
 * What a lead needs before it leaves a stage: the details a lead records today, each a tick box.
 * The choice joins the pipeline's form, which saves it with everything else.
 */
export function NeedsDialog({
  stage,
  needs,
  returnFocusTo,
  onDone,
  onClose,
}: {
  /** The stage's name as it stands in the form. */
  stage: string;
  needs: readonly StageExitField[];
  returnFocusTo: ReturnFocusTo;
  onDone: (needs: StageExitField[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('pipelineSettings');
  const fieldName = useTranslations('pipelineSettings.stageField');
  const common = useTranslations('common');
  const [ticked, setTicked] = useState<ReadonlySet<StageExitField>>(() => new Set(needs));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            // The dialog stands inside the pipeline's form, which would save itself.
            event.stopPropagation();
            onDone(RECORDED_STAGE_EXIT_FIELDS.filter((field) => ticked.has(field)));
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('needsTitle', { name: stage })}</DialogTitle>
            <DialogDescription>{t('needsIntro')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {RECORDED_STAGE_EXIT_FIELDS.map((field) => (
              <CheckField
                key={field}
                label={fieldName(field)}
                checked={ticked.has(field)}
                onChange={(event) => {
                  const next = new Set(ticked);
                  if (event.target.checked) next.add(field);
                  else next.delete(field);
                  setTicked(next);
                }}
              />
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit">{t('useNeeds')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
