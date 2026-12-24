import type { ReactNode } from 'react';
import { Text } from 'react-native';

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text className={`text-body-phone ${muted ? 'text-text-muted' : 'text-text'}`}>{children}</Text>
  );
}
