/** The drawing's own units: a square of this size, with its middle at 0. */
const SIZE = 200;
/** How much of the half the farthest thing takes, so that nothing touches the edge. */
const ROOM = 0.86;
/** A circle smaller than its dot would not be seen. */
const LEAST = 6;

/**
 * How far the phone was from the place, drawn to scale: the circle that counts by itself around
 * the place, the phone, and the circle it could really be in. It says nothing the facts beside it
 * do not say, so a screen reader passes over it.
 */
export function WherePhoneWas({
  distanceM,
  allowedM,
  accuracyM,
  legend,
}: {
  distanceM: number;
  allowedM: number;
  accuracyM: number | null;
  legend: { place: string; phone: string; could: string };
}) {
  const reach = accuracyM ?? 0;
  const farthest = Math.max(allowedM, distanceM + reach, 1);
  // The place and the phone stand level, and the drawing is moved so that both circles fit.
  const left = -Math.max(allowedM, reach - distanceM);
  const right = Math.max(allowedM, distanceM + reach);
  const scale = (SIZE * ROOM) / Math.max(right - left, farthest);
  const x = (metres: number) => (metres - (left + right) / 2) * scale;
  const half = SIZE / 2;
  return (
    <figure className="flex min-w-0 flex-col gap-2.5">
      <svg
        aria-hidden
        viewBox={`${String(-half)} ${String(-half)} ${String(SIZE)} ${String(SIZE)}`}
        className="bg-surface-2 aspect-4/3 w-full max-w-sm rounded-xl"
      >
        {reach > 0 ? (
          <circle
            cx={x(distanceM)}
            r={Math.max(reach * scale, LEAST)}
            className="fill-danger opacity-20"
          />
        ) : null}
        <circle
          r={Math.max(allowedM * scale, LEAST)}
          cx={x(0)}
          className="stroke-accent fill-accent-soft"
          strokeWidth={1.5}
        />
        <line x1={x(0)} x2={x(distanceM)} className="stroke-text-muted" strokeDasharray="3 3" />
        <circle cx={x(0)} r={3.5} className="fill-accent" />
        <circle cx={x(distanceM)} r={3.5} className="fill-danger" />
      </svg>
      <figcaption className="text-text-muted text-body-dense flex flex-wrap gap-x-4 gap-y-1">
        <Sign look="bg-accent">{legend.place}</Sign>
        <Sign look="bg-danger">{legend.phone}</Sign>
        {reach > 0 ? <Sign look="bg-danger opacity-20">{legend.could}</Sign> : null}
      </figcaption>
    </figure>
  );
}

function Sign({ look, children }: { look: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={`${look} size-2.5 shrink-0 rounded-sm`} />
      {children}
    </span>
  );
}
