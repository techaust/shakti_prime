import type { ReactNode } from 'react';
import { DoneIcon, ICON_SIZE, OpenDownIcon } from './icons';
import { join } from './join';

export type StepState = 'done' | 'now' | 'next';

export interface Step {
  id: string;
  name: ReactNode;
  state: StepState;
  /** The state in words, read out after the name: "Done", "Now", "To come". */
  stateText: string;
  /** A day or a person under the name, only where the record holds one. */
  detail?: ReactNode;
}

/** Its colours stay in a contrast theme of the system, which would take the fills away. */
const BAR = {
  done: 'forced-color-adjust-none bg-accent',
  now: 'forced-color-adjust-none bg-accent',
  next: 'forced-color-adjust-none bg-surface-3',
} as const satisfies Record<StepState, string>;

/** The step's number, or a tick once it is done; the step of today stands in a ring. */
function Mark({ step, number }: { step: Step; number: number }) {
  return (
    <span
      aria-hidden
      className={join(
        'text-caption grid size-6 shrink-0 place-items-center rounded-full font-medium tabular-nums',
        step.state === 'done' && 'bg-accent-soft text-accent-text',
        step.state === 'now' && 'bg-accent text-accent-fg',
        step.state === 'next' && 'border-border-strong text-text-muted border',
      )}
    >
      {step.state === 'done' ? <DoneIcon className={ICON_SIZE.inline} /> : number}
    </span>
  );
}

function StepWords({ step }: { step: Step }) {
  return (
    <span className="min-w-0 break-words">
      <span className={step.state === 'now' ? 'font-semibold' : 'text-text-muted'}>
        {step.name}
      </span>
      <span className="sr-only">{`, ${step.stateText}`}</span>
      {step.detail === undefined ? null : (
        <span className="text-text-subtle text-caption block">{step.detail}</span>
      )}
    </span>
  );
}

/**
 * The steps a record goes through as one line (docs/08-design-system.md §6): done, now and to come,
 * each with its number or a tick and its words. Where the line has no room, as on a phone, it is a bar in segments with where the
 * record is and what comes next, and the whole list behind one press of the browser's own
 * `details`, so it needs no script.
 */
export function StepLine({
  label,
  steps,
  progressText,
  nextText,
  allLabel,
}: {
  /** What the line shows, for screen readers: "Steps of this project". */
  label: string;
  steps: readonly Step[];
  /** Where it is narrow: "Step 4 of 10: Feasibility". */
  progressText: ReactNode;
  /** Where it is narrow: "Next: Agreement"; left out at the last step. */
  nextText?: ReactNode;
  /** Where it is narrow, the words that open the whole list: "See every step". */
  allLabel: ReactNode;
}) {
  // Six steps have room for their words in half a page; more of them need a whole one.
  const few = steps.length <= 6;
  return (
    <div className="@container">
      <ol aria-label={label} className={join('hidden gap-2', few ? '@2xl:flex' : '@5xl:flex')}>
        {steps.map((step, i) => (
          <li
            key={step.id}
            aria-current={step.state === 'now' ? 'step' : undefined}
            className="flex min-w-0 flex-1 flex-col gap-2"
          >
            <span aria-hidden className={join('h-1 rounded-full', BAR[step.state])} />
            <span className="text-body-dense flex min-w-0 flex-col items-start gap-1">
              <Mark step={step} number={i + 1} />
              <StepWords step={step} />
            </span>
          </li>
        ))}
      </ol>
      <div className={join('flex flex-col gap-2', few ? '@2xl:hidden' : '@5xl:hidden')}>
        <div aria-hidden className="flex gap-1">
          {steps.map((step) => (
            <span key={step.id} className={join('h-1.5 flex-1 rounded-full', BAR[step.state])} />
          ))}
        </div>
        <p className="font-semibold">{progressText}</p>
        {nextText === undefined ? null : <p className="text-text-muted">{nextText}</p>}
        <details className="group">
          <summary className="text-accent-text min-h-control-phone flex cursor-pointer list-none items-center gap-1.5 font-medium [&::-webkit-details-marker]:hidden">
            {allLabel}
            <OpenDownIcon
              aria-hidden
              className={join(
                ICON_SIZE.inline,
                'shrink-0 transition-transform group-open:rotate-180',
              )}
            />
          </summary>
          <ol aria-label={label} className="flex flex-col gap-3 pt-1 pb-2">
            {steps.map((step, i) => (
              <li
                key={step.id}
                aria-current={step.state === 'now' ? 'step' : undefined}
                className="flex items-start gap-2.5"
              >
                <Mark step={step} number={i + 1} />
                <StepWords step={step} />
              </li>
            ))}
          </ol>
        </details>
      </div>
    </div>
  );
}
