import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { formText } from './form-data';
import { useCommaWords } from './use-comma-words';

/** The boxes that held no number as the form was last sent, in their order, with what stood there. */
interface Sent {
  press: number;
  wrong: ReadonlyMap<string, string>;
}

/**
 * `useCommaWords()` for a form whose boxes keep their own text: it holds what stood in the wrong
 * ones as the form was last sent, so that a box says how to write the number it held then.
 */
export function useSentCommas() {
  const words = useCommaWords();
  const t = useTranslations('common.number');
  const [sent, setSent] = useState<Sent>({ press: 0, wrong: new Map() });

  /** Holds the wrong boxes, for a form that finds them by itself. */
  function keep<N extends string>(
    form: HTMLFormElement,
    names: readonly N[],
    read?: (name: N, typed: string) => unknown,
  ) {
    const data = new FormData(form);
    const wrong = new Map<string, string>();
    for (const name of names) {
      const typed = formText(data, name);
      const refused = typed !== '' && read !== undefined && read(name, typed) === undefined;
      if (refused || words(typed) !== undefined) wrong.set(name, typed);
    }
    setSent(({ press }) => ({ press: press + 1, wrong }));
    return wrong;
  }

  return {
    keep,
    /**
     * The same for a form whose numbers the server checks, which would hear of a box left empty:
     * true when a comma of one cannot be taken, or `read` gives nothing for what stands in it, and
     * the keyboard goes to the first of them.
     */
    stops<N extends string>(
      form: HTMLFormElement,
      names: readonly N[],
      read?: (name: N, typed: string) => number | undefined,
    ): boolean {
      const [first] = keep(form, names, read).keys();
      if (first === undefined) return false;
      const box = form.elements.namedItem(first);
      if (box instanceof HTMLElement) box.focus();
      return true;
    },
    /**
     * How to write what the box held, or undefined when it held a number. That of the first box is
     * read out at once: the keyboard may stand in it already, and then nothing else would say it.
     */
    said(name: string, whole = false): ReactNode {
      const typed = sent.wrong.get(name);
      if (typed === undefined) return undefined;
      const sentence = words(typed, whole) ?? t(whole ? 'whole' : 'figure');
      const [first] = sent.wrong.keys();
      if (name !== first) return sentence;
      return (
        <span key={sent.press} role="alert">
          {sentence}
        </span>
      );
    },
  };
}
