import { Fold } from '@shakti/ui/fold';

/** The keys of a page with a list beside its item, folded away; a phone has none. */
export function KeysFold({
  title,
  keys,
}: {
  title: string;
  /** What each does, with the keys that do it. */
  keys: readonly { says: string; keys: readonly string[] }[];
}) {
  return (
    <div className="max-md:hidden">
      <Fold title={title}>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 pt-2">
          {keys.map(({ says, keys: names }) => (
            <div key={says} className="contents">
              <dt className="flex gap-1">
                {names.map((name) => (
                  <kbd
                    key={name}
                    className="border-border-strong bg-surface-2 text-caption rounded-sm border px-1.5 py-0.5"
                  >
                    {name}
                  </kbd>
                ))}
              </dt>
              <dd className="text-text-muted">{says}</dd>
            </div>
          ))}
        </dl>
      </Fold>
    </div>
  );
}
