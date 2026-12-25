import { useState } from 'react';
import { formText } from './form-data';
import { useCommaWords } from './use-comma-words';

/**
 * `useCommaWords()` for a form whose boxes keep their own text: it holds what stood in them as the
 * form was last sent, so that a box says how to write the number it held then.
 */
export function useSentCommas() {
  const words = useCommaWords();
  const [sent, setSent] = useState<Readonly<Record<string, string>>>({});
  const keep = (form: HTMLFormElement, names: readonly string[]) => {
    const data = new FormData(form);
    const typed = Object.fromEntries(names.map((name) => [name, formText(data, name)]));
    setSent(typed);
    return names.find((name) => words(typed[name] ?? '') !== undefined);
  };
  return {
    /** Holds what stands in the boxes, for a form that finds the wrong ones by itself. */
    keep: (form: HTMLFormElement, names: readonly string[]) => {
      keep(form, names);
    },
    /**
     * The same for a form whose numbers the server checks, which would hear of a box left empty:
     * true when the comma of one cannot be taken, and the keyboard goes to the first of them.
     */
    stops: (form: HTMLFormElement, names: readonly string[]): boolean => {
      const wrong = keep(form, names);
      if (wrong === undefined) return false;
      const box = form.elements.namedItem(wrong);
      if (box instanceof HTMLElement) box.focus();
      return true;
    },
    /** How to write what the box held, or undefined when no comma was wrong with it. */
    said: (name: string, whole?: boolean) => words(sent[name] ?? '', whole),
  };
}
