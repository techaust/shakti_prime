'use client';

import { cn, Textarea } from '@shakti/ui';

/** One line as high as every other box, and each line more as high as its words. */
const LINES =
  'min-h-control max-md:min-h-control-phone py-[calc((var(--spacing-control)-2px-1lh)/2)] max-md:py-[calc((var(--spacing-control-phone)-2px-1lh)/2)]';

/**
 * The box of a name of one line, which can be read whole: where the name does not fit, as with
 * large text on a phone, it goes on in a second line and the box grows with it. A name holds no
 * line breaks, so Enter saves the form, as in any other box of one line.
 */
export function NameBox({
  value,
  maxLength,
  onName,
}: {
  value: string;
  maxLength: number;
  onName: (name: string) => void;
}) {
  return (
    <span
      data-name={value}
      className={cn(
        // The name drawn unseen in the same place gives the box its height.
        'after:invisible after:col-start-1 after:row-start-1 after:border after:px-3 after:break-words after:whitespace-pre-wrap after:content-[attr(data-name)_"_"]',
        'grid min-w-0 after:min-w-0 after:py-[calc((var(--spacing-control)-2px-1lh)/2)] max-md:after:py-[calc((var(--spacing-control-phone)-2px-1lh)/2)]',
      )}
    >
      <Textarea
        rows={1}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        className={cn(LINES, 'col-start-1 row-start-1 resize-none overflow-hidden break-words')}
        onChange={(event) => {
          onName(event.target.value.replace(/\s*[\r\n]+\s*/g, ' '));
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
    </span>
  );
}
