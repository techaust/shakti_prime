'use client';

import { Textarea } from '@shakti/ui';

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
      // The name drawn unseen in the same place gives the box its height: one line is as high as any
      // other box.
      className="grid min-w-0 after:invisible after:col-start-1 after:row-start-1 after:min-w-0 after:border after:px-3 after:py-1.75 after:break-words after:whitespace-pre-wrap after:content-[attr(data-name)_'_'] max-md:after:py-2.5"
    >
      <Textarea
        rows={1}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        className="min-h-control max-md:min-h-control-phone col-start-1 row-start-1 resize-none overflow-hidden py-1.75 break-words max-md:py-2.5"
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
