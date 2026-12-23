import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Icon } from '../components/ui';
import { Wrong } from '../components/choice';
import { useTextSize } from '../components/text-size';
import { whenOf } from '../dates';
import { t } from '../i18n';
import { Picture, stageWords, usePhoto } from './photo-state';

export interface TilePhoto {
  /** The photo's local id while the phone has it, or the office's file id. */
  photoId: string;
  /** "Photo 2". */
  name: string;
  /** Beside its name: "Counts as a site photo". */
  note?: string | undefined;
  /** Asks before the photo is taken off. */
  onRemove?: (() => void) | undefined;
}

/** The shape of a picture in a page, as the camera's own is. */
const SHAPE = 4 / 3;

/** Photos two by two, each with where it stands, then the way to take another. */
export function PhotoTiles({
  photos,
  add,
  error,
  now,
}: {
  photos: readonly TilePhoto[];
  add?: { label: string; name?: string; onPress: () => void } | undefined;
  /** What is wrong with the answer the photos are, under them. */
  error?: string | undefined;
  now: Date;
}) {
  const { footInPage } = useTextSize();
  const cells: ReactNode[] = photos.map((photo) => (
    <PhotoTile key={photo.photoId} {...photo} now={now} />
  ));
  if (add !== undefined) {
    cells.push(
      <Pressable
        key="add"
        accessibilityRole="button"
        accessibilityLabel={add.name ?? add.label}
        {...(error === undefined ? {} : { accessibilityHint: error })}
        onPress={add.onPress}
        className={`min-h-control items-center justify-center gap-2 rounded-lg border border-dashed p-2 active:bg-surface-2 ${
          error === undefined ? 'border-border-strong' : 'border-danger'
        }`}
        style={{ aspectRatio: SHAPE }}
      >
        <Icon name="photo" color="text" size={20} />
        <Text className="text-center text-body-phone font-medium text-text">{add.label}</Text>
      </Pressable>,
    );
  }
  const across = footInPage ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(cells.length / across) }, (_row, i) =>
    cells.slice(i * across, (i + 1) * across),
  );
  return (
    <View className="gap-3">
      {rows.map((row, i) => (
        <View key={String(i)} className="flex-row items-start gap-3">
          {row.map((cell, j) => (
            <View key={String(j)} className="flex-1">
              {cell}
            </View>
          ))}
          {row.length < across ? <View className="flex-1" /> : null}
        </View>
      ))}
      <Wrong>{error}</Wrong>
    </View>
  );
}

function PhotoTile({ photoId, name, note, onRemove, now }: TilePhoto & { now: Date }) {
  const photo = usePhoto(photoId);
  const lines = [
    note,
    photo?.takenAt === undefined ? undefined : whenOf(photo.takenAt, now),
    photo === undefined ? undefined : stageWords(photo.stage),
  ].filter((line) => line !== undefined);
  return (
    <View className="gap-1">
      <View
        className="overflow-hidden rounded-lg border border-border"
        style={{ aspectRatio: SHAPE }}
      >
        <Picture photo={photo} label={name} fit="cover" />
      </View>
      {/* The picture above says its name to a screen reader. */}
      <Text
        importantForAccessibility="no"
        className="text-body-dense font-medium text-text"
      >
        {name}
      </Text>
      {lines.map((line) => (
        <Text key={line} className="text-body-dense text-text-muted">
          {line}
        </Text>
      ))}
      {onRemove === undefined ? null : (
        <Button
          variant="quiet"
          label={t('photos.removeShort')}
          name={t('photos.removeNamed', { photo: name })}
          onPress={onRemove}
        />
      )}
    </View>
  );
}
