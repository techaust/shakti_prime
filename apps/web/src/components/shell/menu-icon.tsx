/**
 * A menu entry's icon, drawn from the menu's sprite (`menu-icons.ts`) by the entry's id: the
 * drawing is fetched once and kept, so the page carries only this reference. Its size and colour
 * come from where it is shown, its stroke from the sprite, as lucide's own icons drew it.
 */
export function MenuIcon({ sprite, id }: { sprite: string; id: string }) {
  return (
    <svg aria-hidden="true" width="24" height="24">
      <use href={`${sprite}#${id}`} />
    </svg>
  );
}
