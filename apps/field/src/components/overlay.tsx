import { createContext, use, useEffect, useRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShownContext } from '../navigation/shown';

/**
 * True while the authenticator code is asked over the open app: a question or a sheet has a window
 * of its own, above every screen, so it is put away until the code is accepted.
 */
export const CoveredContext = createContext(false);

/**
 * What lies on top of a screen: a question in the middle, or a sheet at the foot. The phone's Back
 * closes it before anything beneath it, and a screen reader stays inside it. It belongs to its
 * screen: when another opens, as an alert's does, it closes, and nothing asked in it is done. So it
 * does when what it is about leaves the phone and the screen no longer draws it: given back, it does
 * not open again by itself.
 */
export function Overlay({
  open,
  place,
  label,
  onClose,
  children,
}: {
  open: boolean;
  place: 'middle' | 'foot';
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const covered = use(CoveredContext);
  const shown = use(ShownContext);
  const insets = useSafeAreaInsets();
  const close = useRef(onClose);
  const opened = useRef(open);
  useEffect(() => {
    close.current = onClose;
    opened.current = open;
  });
  useEffect(() => {
    if (open && !shown) close.current();
  }, [open, shown]);
  useEffect(
    () => () => {
      if (opened.current) close.current();
    },
    [],
  );
  return (
    <Modal
      visible={open && shown && !covered}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={place === 'foot' ? 'slide' : 'fade'}
      onRequestClose={onClose}
    >
      <View
        className={`flex-1 ${place === 'foot' ? 'justify-end' : 'justify-center px-4'}`}
        style={{ paddingTop: insets.top, paddingBottom: place === 'middle' ? insets.bottom : 0 }}
      >
        {/* A press beside it closes it. A screen reader starts at its title and has its button. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          className="absolute inset-0 bg-bg opacity-70"
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={label}
          className={`max-h-full border border-border-strong bg-surface ${
            place === 'foot' ? 'rounded-t-xl' : 'rounded-xl'
          }`}
          style={place === 'foot' ? { paddingBottom: insets.bottom } : {}}
        >
          <ScrollView className="grow-0" contentContainerClassName="gap-4 p-4">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
