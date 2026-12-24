import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Icon } from './icon';

/**
 * What to do now, at the top of a page (docs/08-design-system.md §6, the kit's `WaitBand`): `you`
 * when it is this person's to do, `others` when something came back or waits for somebody, `plain`
 * when there is nothing to do.
 */
export function Band({
  tone,
  title,
  detail,
}: {
  tone: 'you' | 'others' | 'plain';
  title: string;
  detail?: string | undefined;
}) {
  return (
    <View
      accessible
      className={`flex-row items-start gap-3 rounded-xl p-4 ${
        tone === 'you' ? 'bg-accent-soft' : tone === 'others' ? 'bg-warning-soft' : 'bg-surface-2'
      }`}
    >
      <Icon
        name={tone === 'you' ? 'needsYou' : tone === 'others' ? 'waits' : 'goodToKnow'}
        color={tone === 'you' ? 'accent-text' : tone === 'others' ? 'warning' : 'text-muted'}
      />
      <View className="flex-1">
        <Text className="text-body-phone font-semibold text-text">{title}</Text>
        {detail === undefined ? null : (
          <Text
            className={`text-body-phone ${tone === 'others' ? 'text-text' : 'text-text-muted'}`}
          >
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

/** A message the person must read: a refusal, or why they were signed out. */
export function Notice({
  children,
  tone = 'danger',
}: {
  children: ReactNode;
  tone?: 'danger' | 'info';
}) {
  return (
    <View
      accessible
      accessibilityRole="alert"
      className={`flex-row items-start gap-3 rounded-xl p-3 ${tone === 'danger' ? 'bg-danger-soft' : 'bg-info-soft'}`}
    >
      <Icon
        name={tone === 'danger' ? 'wentWrong' : 'goodToKnow'}
        color={tone === 'danger' ? 'danger' : 'info'}
      />
      <Text className={`flex-1 text-body-phone ${tone === 'danger' ? 'text-danger' : 'text-info'}`}>
        {children}
      </Text>
    </View>
  );
}
