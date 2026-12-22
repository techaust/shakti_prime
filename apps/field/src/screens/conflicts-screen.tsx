import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Screen } from '../components/ui';
import { t } from '../i18n';
import { describeConflict, type Shown } from '../sync/describe';
import type { OutboxModel } from '../sync/models';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';

const shown = (value: Shown) => ('key' in value ? t(value.key) : value.text);

/**
 * Changes to check (ADR 0012): every command the office did not make as sent, with what the person
 * did, why, both versions side by side and their choice. Nothing leaves the phone's outbox until
 * they have chosen here.
 */
export function ConflictsScreen() {
  const engine = useSyncEngine();
  const status = useSyncStatus();
  const [items, setItems] = useState<readonly OutboxModel[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void engine.toCheck().then((rows) => {
      if (live) setItems(rows);
    });
    return () => {
      live = false;
    };
  }, [engine, status]);

  const choose = (id: string, choice: 'mine' | 'theirs') => {
    setPending(id);
    void engine.resolve(id, choice).finally(() => {
      setPending(null);
    });
  };

  return (
    <Screen title={t('conflicts.title')}>
      {items.length === 0 ? (
        <View className="gap-2 rounded-lg border border-border bg-surface p-6">
          <Body>{t('conflicts.emptyTitle')}</Body>
          <Body muted>{t('conflicts.emptyBody')}</Body>
        </View>
      ) : (
        <Body muted>{t('conflicts.intro')}</Body>
      )}
      {items.map((item) => {
        const view = describeConflict(item);
        return (
          <View
            key={item.id}
            accessibilityLabel={t(view.title)}
            className="gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <Text accessibilityRole="header" className="text-body-phone font-semibold text-text">
              {t(view.title)}
            </Text>
            <Body>{t(view.why)}</Body>
            <Body muted>
              {t('conflicts.madeAt', {
                time: new Date(item.clientTime).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </Body>
            {view.rows.map((row) => (
              <View key={row.label} className="gap-1 border-t border-border pt-2">
                <Text className="text-caption text-text-muted">{t(row.label)}</Text>
                <Body>{`${t('conflicts.yours')}: ${shown(row.mine)}`}</Body>
                <Body>{`${t('conflicts.office')}: ${shown(row.office)}`}</Body>
              </View>
            ))}
            {view.canSendAgain ? (
              <>
                <Button
                  label={t('conflicts.keep')}
                  pending={pending === item.id}
                  onPress={() => {
                    choose(item.id, 'mine');
                  }}
                />
                <Button
                  variant="secondary"
                  label={t('conflicts.discard')}
                  pending={pending === item.id}
                  onPress={() => {
                    choose(item.id, 'theirs');
                  }}
                />
              </>
            ) : (
              <Button
                variant="secondary"
                label={t('conflicts.dismiss')}
                pending={pending === item.id}
                onPress={() => {
                  choose(item.id, 'theirs');
                }}
              />
            )}
          </View>
        );
      })}
    </Screen>
  );
}
