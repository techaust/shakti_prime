import { contrastMinimums, contrastRatio, resolve } from '@shakti/tokens';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { setBackgroundColorAsync } from 'expo-system-ui';
import { Text } from 'react-native';
import { t } from './i18n';
import { keepLook, readLook } from './look-store';
import { LookPanel } from './screens/look-panel';
import { ThemeRoot, useColors, type ColorName } from './theme';

let mockPhoneTheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockPhoneTheme,
}));

const store = Storage as unknown as { getItemSync: jest.Mock; setItemSync: jest.Mock };
const asMock = (value: unknown) => value as jest.Mock;

function Shade() {
  const colors = useColors();
  return <Text testID="shade">{`${colors.surface} ${colors['text-muted']}`}</Text>;
}
const shade = (theme: 'light' | 'dark', contrast: 'standard' | 'high' = 'standard') => {
  const colors = resolve(theme, contrast);
  return `${colors.surface} ${colors['text-muted']}`;
};
const shown = () => screen.getByTestId('shade').props.children as string;
const open = () =>
  render(
    <ThemeRoot>
      <Shade />
      <LookPanel />
    </ThemeRoot>,
  );
const choose = (key: 'phone' | 'light' | 'dark') =>
  fireEvent.press(screen.getByRole('radio', { name: t(`look.${key}`) }));
const contrast = () =>
  screen.getByRole('checkbox', { name: `${t('look.contrast')}, ${t('look.contrastHint')}` });

describe('how the app looks', () => {
  beforeEach(() => {
    mockPhoneTheme = 'light';
    keepLook({ theme: 'phone', contrast: 'standard' });
    asMock(setBackgroundColorAsync).mockClear();
  });

  it('follows the phone until the person chooses, and changes at once when they do', async () => {
    mockPhoneTheme = 'dark';
    await open();
    expect(shown()).toBe(shade('dark'));
    await choose('light');
    expect(shown()).toBe(shade('light'));
    expect(screen.getByRole('radio', { name: t('look.light') }).props.accessibilityState).toEqual({
      selected: true,
    });
    await choose('phone');
    expect(shown()).toBe(shade('dark'));
    // The ground behind the app, seen while it turns or opens, goes with it.
    expect(asMock(setBackgroundColorAsync).mock.calls).toEqual([
      [resolve('dark').surface],
      [resolve('light').surface],
      [resolve('dark').surface],
    ]);
  });

  it('makes letters and lines stronger in light and in dark', async () => {
    await open();
    await fireEvent.press(contrast());
    expect(shown()).toBe(shade('light', 'high'));
    await choose('dark');
    expect(shown()).toBe(shade('dark', 'high'));
    expect(contrast().props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(contrast());
    expect(shown()).toBe(shade('dark'));
  });

  it('is kept on the phone: an app opened again draws in it from its first screen', async () => {
    const first = await open();
    await choose('dark');
    await fireEvent.press(contrast());
    await first.unmount();
    await open();
    expect(shown()).toBe(shade('dark', 'high'));
  });

  it('is the phone’s own when what is kept cannot be read, and still shown when it cannot be kept', async () => {
    for (const kept of ['{', '[]', '"dark"', '{"theme":"pink","contrast":7}']) {
      Storage.setItemSync('shakti.look', kept);
      expect(readLook()).toEqual({ theme: 'phone', contrast: 'standard' });
    }
    store.getItemSync.mockImplementationOnce(() => {
      throw new Error('the store is locked');
    });
    expect(readLook()).toEqual({ theme: 'phone', contrast: 'standard' });
    await open();
    store.setItemSync.mockImplementationOnce(() => {
      throw new Error('the phone is full');
    });
    await choose('dark');
    expect(shown()).toBe(shade('dark'));
  });
});

/** Every colour of words on the ground they stand on, as the app's parts pair them. */
const WORDS: [words: ColorName, ground: ColorName][] = [
  ['text', 'surface'],
  ['text-muted', 'surface'],
  ['accent-text', 'surface'],
  ['danger', 'surface'],
  ['text', 'surface-2'],
  ['text-muted', 'surface-2'],
  ['text', 'accent-soft'],
  ['text-muted', 'accent-soft'],
  ['text', 'warning-soft'],
  ['success', 'success-soft'],
  ['warning', 'warning-soft'],
  ['danger', 'danger-soft'],
  ['info', 'info-soft'],
  ['accent-fg', 'accent'],
  // The words of a danger button, and of the count on the bar.
  ['surface', 'danger'],
];
/** What is not words and carries a meaning: outlines, marks and icons. */
const MARKS: [mark: ColorName, ground: ColorName][] = [
  ['border-strong', 'surface'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['danger', 'surface'],
  ['accent-text', 'accent-soft'],
  ['text-muted', 'surface-3'],
  ['danger', 'danger-soft'],
  ['warning', 'warning-soft'],
];

const LOOKS: ['light' | 'dark', 'standard' | 'high'][] = [
  ['light', 'standard'],
  ['light', 'high'],
  ['dark', 'standard'],
  ['dark', 'high'],
];

describe.each(LOOKS)('the colours in %s, %s contrast', (theme, level) => {
  const colors = resolve(theme, level);
  // The minimums a pair must reach: AA, and for higher contrast the tokens' own.
  const least = contrastMinimums(level === 'high' ? 80 : 30);

  it.each(WORDS)('%s can be read on %s', (words, ground) => {
    expect(contrastRatio(colors[words], colors[ground])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MARKS)('%s can be seen on %s', (mark, ground) => {
    expect(contrastRatio(colors[mark], colors[ground])).toBeGreaterThanOrEqual(3);
  });
  it('the app’s first text reaches the tokens’ own minimum', () => {
    expect(contrastRatio(colors.text, colors.surface)).toBeGreaterThanOrEqual(least.text);
    expect(contrastRatio(colors['text-muted'], colors.surface)).toBeGreaterThanOrEqual(least.text);
  });
});
