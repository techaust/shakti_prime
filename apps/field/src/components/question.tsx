import { Text, View } from 'react-native';
import { Button } from './button';
import { Overlay } from './overlay';
import { useTextSize } from './text-size';

/**
 * Asked before what cannot be taken back (docs/08-design-system.md §6, the kit's `Question`): what
 * happens, who sees it, and a button that names it, beside the one that keeps things as they are.
 */
export function Question({
  open,
  title,
  detail,
  confirmLabel,
  keepLabel,
  serious = false,
  pending = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  detail: string;
  /** What happens, never "Yes" or "OK": "Mark it done". */
  confirmLabel: string;
  keepLabel: string;
  /** Something of the person's is lost by it: the button is in the danger colour. */
  serious?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { stacked } = useTextSize();
  return (
    <Overlay
      open={open}
      place="middle"
      label={title}
      onClose={() => {
        // An act on its way is not stopped by closing its question.
        if (!pending) onClose();
      }}
    >
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-h3 font-semibold text-text">
          {title}
        </Text>
        <Text className="text-body-phone text-text-muted">{detail}</Text>
      </View>
      <View className={`gap-2 ${stacked ? 'flex-col-reverse' : 'flex-row justify-end'}`}>
        <Button variant="secondary" label={keepLabel} disabled={pending} onPress={onClose} />
        <Button
          variant={serious ? 'danger' : 'primary'}
          label={confirmLabel}
          pending={pending}
          onPress={onConfirm}
        />
      </View>
    </Overlay>
  );
}
