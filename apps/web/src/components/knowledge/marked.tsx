import { markFound } from '../../screens/found-words';

/** A text of a file, as plain text, with the words it was found by marked. */
export function Marked({ text, find }: { text: string; find: string }) {
  return markFound(text, find).map((piece, at) =>
    piece.found ? (
      <mark key={at} className="bg-accent-soft text-text rounded-sm font-medium">
        {piece.text}
      </mark>
    ) : (
      piece.text
    ),
  );
}
