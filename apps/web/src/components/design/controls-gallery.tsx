'use client';

import { Button, Field, toast, type GridSort } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { FailedState } from '@shakti/ui/failed-state';
import { FilterToggle } from '@shakti/ui/filter-toggle';
import { PrintIcon } from '@shakti/ui/icons';
import { MoreMenu } from '@shakti/ui/more-menu';
import { NumberStepper } from '@shakti/ui/number-stepper';
import { PhoneSort } from '@shakti/ui/phone-sort';
import { Question } from '@shakti/ui/question';
import { RadioField } from '@shakti/ui/radio-field';
import { Switch } from '@shakti/ui/switch';
import { useRef, useState, type ReactNode } from 'react';
import type { DesignCopy } from './component-gallery';

type Copy = DesignCopy['controls'];

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-text-muted text-body font-semibold">{title}</h3>
      <div className="bg-surface border-border flex min-w-0 flex-col gap-5 rounded-lg border p-4">
        {children}
      </div>
    </div>
  );
}

/**
 * The shared parts a person works, in one theme of the design preview (docs/08-design-system.md §6).
 * Nothing here is saved: each keeps its state on the page, so its every state can be seen.
 */
export function ControlsGallery({ panel, copy }: { panel: string; copy: Copy }) {
  const [copyToo, setCopyToo] = useState(true);
  const [paid, setPaid] = useState<'cash' | 'loan'>('loan');
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('week');
  const [taking, setTaking] = useState(true);
  const [due, setDue] = useState(true);
  const [mine, setMine] = useState(false);
  const [pumps, setPumps] = useState<number | null>(1);
  const [sort, setSort] = useState<GridSort | null>(null);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  // The menu's item has gone when the question closes; the page's own button has not.
  const [fromMenu, setFromMenu] = useState(false);
  return (
    <>
      <Shelf title={copy.choices}>
        <CheckField
          name={`${panel}-copy`}
          label={copy.tick}
          detail={copy.tickDetail}
          checked={copyToo}
          onChange={(event) => {
            setCopyToo(event.target.checked);
          }}
        />
        <CheckField name={`${panel}-read`} label={copy.tickWrong} error={copy.tickError} />
        <RadioField
          legend={copy.radio}
          name={`${panel}-paid`}
          value={paid}
          onValueChange={setPaid}
          options={[
            { value: 'cash', label: copy.radioCash },
            { value: 'loan', label: copy.radioLoan, detail: copy.radioLoanDetail },
          ]}
        />
        <RadioField
          legend={copy.period}
          name={`${panel}-period`}
          look="chips"
          value={period}
          onValueChange={setPeriod}
          options={[
            { value: 'day', label: copy.day },
            { value: 'week', label: copy.week },
            { value: 'month', label: copy.month },
          ]}
        />
        <Switch
          label={copy.switchName}
          detail={copy.switchDetail}
          checked={taking}
          onCheckedChange={setTaking}
        />
        <Switch
          label={copy.switchFixed}
          detail={copy.switchFixedDetail}
          checked={false}
          disabled
          onCheckedChange={() => undefined}
        />
        <div role="group" aria-label={copy.filtersName} className="flex flex-wrap gap-2">
          <FilterToggle on={due} onChange={setDue} count={copy.filterDueCount}>
            {copy.filterDue}
          </FilterToggle>
          <FilterToggle on={mine} onChange={setMine}>
            {copy.filterMine}
          </FilterToggle>
        </div>
        <Field id={`${panel}-pumps`} label={copy.quantity} helper={copy.quantityHint}>
          <NumberStepper
            value={pumps}
            onValueChange={setPumps}
            min={1}
            max={20}
            unit={copy.quantityUnit}
            lessLabel={copy.less}
            moreLabel={copy.more}
          />
        </Field>
        <PhoneSort
          label={copy.sort}
          ownOrder={copy.sortOwn}
          orders={[
            { columnId: 'village', direction: 'asc', text: copy.sortName },
            { columnId: 'village', direction: 'desc', text: copy.sortNameBack },
          ]}
          sort={sort}
          onSortChange={setSort}
        />
      </Shelf>

      <Shelf title={copy.actions}>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setFromMenu(false);
              setAsking(true);
            }}
          >
            {copy.cancelIt}
          </Button>
          <MoreMenu
            label={copy.moreActions}
            failed={copy.didNotOpen}
            buttonRef={more}
            items={[
              {
                id: 'cancel',
                label: copy.cancelIt,
                serious: true,
                onSelect: () => {
                  setFromMenu(true);
                  setAsking(true);
                },
              },
              {
                id: 'print',
                label: copy.printIt,
                icon: <PrintIcon aria-hidden />,
                onSelect: () => {
                  toast(copy.printed);
                },
              },
              {
                id: 'release',
                label: copy.releaseIt,
                unavailableBecause: copy.releaseWhy,
                onSelect: () => undefined,
              },
            ]}
          />
        </div>
        <Question
          open={asking}
          onOpenChange={(open) => {
            setAsking(open);
            setRefused(false);
          }}
          title={copy.ask}
          detail={copy.askDetail}
          confirmLabel={copy.askYes}
          keepLabel={copy.askNo}
          serious
          reason={{
            label: copy.askWhy,
            helper: copy.askWhyHint,
            required: true,
            maxLength: 200,
            missingText: copy.askWhyMissing,
          }}
          error={refused ? copy.askRefused : undefined}
          onConfirm={() => {
            setRefused(true);
          }}
          returnFocusTo={() => (fromMenu ? [more.current] : [])}
          failed={copy.didNotOpen}
        />
        <FailedState
          title={copy.failedName}
          detail={copy.failedDetail}
          reference={copy.failedCode}
          retryLabel={copy.tryAgain}
          onRetry={() => undefined}
        />
      </Shelf>
    </>
  );
}
