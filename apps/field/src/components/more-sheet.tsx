import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from '../i18n';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { Overlay } from './overlay';

/** One thing a page can also do. */
export interface MoreItem {
  key: string;
  label: string;
  icon: IconName;
  /** It cannot be taken back: it stands last, in the danger colour, and asks a `Question`. */
  serious?: boolean;
  onPress: () => void;
}

/**
 * The button with the three dots at the foot, and the sheet it opens: what the page offers beside
 * its main button. A page with nothing more to offer has no such button.
 */
export function More({
  title,
  items,
  wide = false,
}: {
  title: string;
  items: readonly MoreItem[];
  /** It stands alone at the foot: the button says its title beside the dots. */
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const close = () => {
    setOpen(false);
  };
  const ordered = [...items.filter((i) => i.serious !== true), ...items.filter((i) => i.serious)];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(true);
        }}
        className={`min-h-control min-w-control flex-row items-center justify-center gap-2 rounded-md border border-border-strong bg-surface active:bg-surface-2 ${wide ? 'grow px-3' : ''}`}
      >
        <Icon name="more" color="text" />
        {wide ? (
          <Text className="shrink text-body-phone font-medium text-text">{title}</Text>
        ) : null}
      </Pressable>
      <Overlay open={open} place="foot" label={title} onClose={close}>
        <Text accessibilityRole="header" className="text-h3 font-semibold text-text">
          {title}
        </Text>
        <View>
          {ordered.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => {
                close();
                item.onPress();
              }}
              className="min-h-control flex-row items-center gap-3 rounded-md py-3 active:bg-surface-2"
            >
              <Icon name={item.icon} color={item.serious === true ? 'danger' : 'text-muted'} />
              <Text
                className={`flex-1 text-body-phone font-medium ${
                  item.serious === true ? 'text-danger' : 'text-text'
                }`}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Button variant="secondary" label={t('parts.close')} onPress={close} />
      </Overlay>
    </>
  );
}
