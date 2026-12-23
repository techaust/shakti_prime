import { useId, type ComponentProps, type ReactNode } from 'react';
import { NeedsYouIcon } from './icons';
import { join } from './join';

/** The browser's own tick box in the accent, 16 px as text is; its label makes the target larger. */
export const tickClasses =
  'accent-accent size-4 shrink-0 cursor-pointer disabled:cursor-not-allowed';

/** The label of a tick box or a radio button: the whole of it can be pressed, 44 px on a phone. */
export const tickLabelClasses =
  'flex cursor-pointer items-start gap-2.5 py-1 max-md:min-h-control-phone max-md:py-2.5';

/**
 * A tick box on its own, such as one in a row; it needs a name, `aria-label` or a label's. The box
 * is 16 px, too small for a finger: on a phone its caller puts a label of 44 px each way around
 * it, as `DataGrid` does on its cards. One with words beside it is a `CheckField`, which has that.
 */
export function Checkbox(props: Omit<ComponentProps<'input'>, 'type' | 'className'>) {
  return <input {...props} type="checkbox" className={tickClasses} />;
}

/** The line under a choice that is wrong or missing: the sign and the sentence. */
export function ChoiceError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="text-danger text-body flex items-start gap-1.5">
      <NeedsYouIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * A tick box with its words (docs/08-design-system.md §6): something that is so or not so, sent with
 * its form. What takes effect at once is a `Switch`. Plain markup in a module of its own, so that
 * a public page has it without the rest of the kit.
 */
export function CheckField({
  label,
  detail,
  error,
  ...props
}: Omit<ComponentProps<'input'>, 'type' | 'className'> & {
  label: ReactNode;
  detail?: ReactNode;
  /** A sentence from the message catalogue; its presence marks the box wrong. */
  error?: ReactNode;
}) {
  const id = useId();
  const wrong = error !== undefined && error !== null;
  const described = join(wrong && `${id}-error`, detail !== undefined && `${id}-detail`);
  return (
    <div className="flex flex-col gap-1">
      <label className={tickLabelClasses}>
        {/* The box is centred on the first line of its words, whatever their size. */}
        <span className="flex h-lh items-center">
          <Checkbox
            {...props}
            aria-labelledby={`${id}-label`}
            aria-invalid={wrong || undefined}
            aria-describedby={described === '' ? undefined : described}
          />
        </span>
        <span className="min-w-0">
          <span id={`${id}-label`}>{label}</span>
          {detail === undefined ? null : (
            <span id={`${id}-detail`} className="text-text-muted text-body-dense block">
              {detail}
            </span>
          )}
        </span>
      </label>
      {wrong ? <ChoiceError id={`${id}-error`}>{error}</ChoiceError> : null}
    </div>
  );
}
