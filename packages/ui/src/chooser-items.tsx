import { toggleColumn } from './data-grid-chooser';
import { canHideColumn, columnLabel, type GridDensity } from './data-grid-state';
import type { ColumnChooser, DataGridColumn, DensityChoice } from './data-grid';
import type { DropdownMenuParts } from './deferred-menu';

/** What the menu of a `DataGrid` offers: a tick for each column that may be hidden, and the row height. */
export function ChooserItems<T>({
  menu,
  columns,
  chooser,
  density,
  densityChoice,
}: {
  menu: DropdownMenuParts;
  columns: readonly DataGridColumn<T>[];
  chooser: ColumnChooser | undefined;
  density: GridDensity;
  densityChoice: DensityChoice | undefined;
}) {
  return (
    <>
      {chooser === undefined ? null : (
        <>
          <menu.DropdownMenuLabel>{chooser.label}</menu.DropdownMenuLabel>
          {columns.map((c) => {
            const name = columnLabel(c);
            if (name === undefined) return null;
            const hideable = canHideColumn(c, columns);
            return (
              <menu.DropdownMenuCheckboxItem
                key={c.id}
                checked={!hideable || !chooser.hidden.includes(c.id)}
                disabled={!hideable}
                // Stays open, so several columns can be changed in one go.
                onSelect={(e) => {
                  e.preventDefault();
                }}
                onCheckedChange={() => {
                  chooser.onHiddenChange(toggleColumn(columns, chooser.hidden, c.id));
                }}
              >
                {name}
              </menu.DropdownMenuCheckboxItem>
            );
          })}
        </>
      )}
      {densityChoice === undefined ? null : (
        <>
          {chooser === undefined ? null : <menu.DropdownMenuSeparator />}
          <menu.DropdownMenuLabel>{densityChoice.label}</menu.DropdownMenuLabel>
          <menu.DropdownMenuRadioGroup
            value={density}
            onValueChange={(value) => {
              densityChoice.onChange(value === 'compact' ? 'compact' : 'comfortable');
            }}
          >
            <menu.DropdownMenuRadioItem value="comfortable">
              {densityChoice.comfortable}
            </menu.DropdownMenuRadioItem>
            <menu.DropdownMenuRadioItem value="compact">
              {densityChoice.compact}
            </menu.DropdownMenuRadioItem>
          </menu.DropdownMenuRadioGroup>
        </>
      )}
    </>
  );
}
