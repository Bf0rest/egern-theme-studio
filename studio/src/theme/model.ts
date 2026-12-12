export const SURFACE_ANCHOR_KEYS = [
  'groupedBackground',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
] as const;

export const STRUCTURE_KEYS = [
  'groupedBackground',
  'background',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
  'tabBarBackground',
] as const;

export const CONTROL_KEYS = ['accent'] as const;

export const CATEGORY_KEYS = [
  'blue',
  'green',
  'orange',
  'purple',
  'red',
  'cyan',
  'indigo',
  'teal',
  'yellow',
] as const;

export const NON_STRUCTURE_KEYS = [
  ...CONTROL_KEYS,
  ...CATEGORY_KEYS,
] as const;

export const ALL_KEYS = [
  ...STRUCTURE_KEYS,
  ...CONTROL_KEYS,
  ...CATEGORY_KEYS,
] as const;

export type SurfaceAnchorKey = (typeof SURFACE_ANCHOR_KEYS)[number];
export type CategoryKey = (typeof CATEGORY_KEYS)[number];
export type NonStructureKey = (typeof NON_STRUCTURE_KEYS)[number];
export type TokenKey = (typeof ALL_KEYS)[number];
export type Mode = 'light' | 'dark';

export type ColorValue = string | null;

export interface ModeColor {
  light: ColorValue;
  dark: ColorValue;
}

export type ThemeColors = Record<TokenKey, ModeColor>;

export interface ThemeState {
  name: string;
  colors: ThemeColors;
}

export type ThemeLocks = Record<CategoryKey, boolean>;
export type ThemeSyncs = Record<NonStructureKey, boolean>;
export type BackgroundMode =
  | 'default'
  | 'groupedBackground'
  | 'secondaryGroupedBackground'
  | 'custom';
export type BackgroundModes = Record<Mode, BackgroundMode>;

export const DEFAULT_BACKGROUND: Record<Mode, string> = {
  light: '#FFFFFF',
  dark: '#000000',
};

export function isNonStructureKey(key: TokenKey): key is NonStructureKey {
  return (NON_STRUCTURE_KEYS as readonly string[]).includes(key);
}

type PresetTable = Readonly<
  Record<TokenKey, readonly [ColorValue, ColorValue]>
>;

const UNTITLED_TABLE: PresetTable = {
  accent: ['#5956EB', '#7279F5'],
  background: ['#FFFFFF', '#000000'],
  blue: ['#3073F1', '#4D94F8'],
  cyan: ['#07A4C3', '#14C5E1'],
  green: ['#0BA875', '#22C68D'],
  groupedBackground: ['#F2F2F7', '#000000'],
  indigo: ['#5956EB', '#7279F5'],
  orange: ['#F26611', '#FA8329'],
  purple: ['#844BF2', '#9974F8'],
  red: ['#EB2E53', '#F85872'],
  secondaryGroupedBackground: ['#FFFFFF', '#1C1C1E'],
  tabBarBackground: [null, null],
  teal: ['#11A697', '#21C6B3'],
  tertiaryGroupedBackground: ['#F2F2F7', '#2C2C2E'],
  yellow: ['#E78B09', '#F8AE18'],
};

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const IMPORT_HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(raw: string): string | null {
  const match = HEX_RE.exec(raw.trim());
  if (!match) return null;
  let body = match[1].toUpperCase();
  if (body.length === 3) {
    body = body
      .split('')
      .map((part) => `${part}${part}`)
      .join('');
  }
  return `#${body}`;
}

export function createPresetTheme(): ThemeState {
  const colors = {} as ThemeColors;
  for (const key of ALL_KEYS) {
    const pair = UNTITLED_TABLE[key];
    colors[key] = { light: pair[0], dark: pair[1] };
  }
  return {
    name: 'Untitled',
    colors,
  };
}

export function createPresetLocks(value = false): ThemeLocks {
  const locks = {} as ThemeLocks;
  for (const key of CATEGORY_KEYS) locks[key] = value;
  return locks;
}

export function createPresetSyncs(value = false): ThemeSyncs {
  const syncs = {} as ThemeSyncs;
  for (const key of NON_STRUCTURE_KEYS) syncs[key] = value;
  return syncs;
}

export function createPresetBackgroundModes(): BackgroundModes {
  return { light: 'default', dark: 'default' };
}

export function inferBackgroundModes(theme: ThemeState): BackgroundModes {
  const inferOne = (mode: Mode): BackgroundMode => {
    const bg = theme.colors.background[mode];
    if (bg !== null && bg === theme.colors.secondaryGroupedBackground[mode]) {
      return 'secondaryGroupedBackground';
    }
    if (bg === DEFAULT_BACKGROUND[mode]) return 'default';
    if (bg !== null && bg === theme.colors.groupedBackground[mode]) {
      return 'groupedBackground';
    }
    return 'custom';
  };
  return {
    light: inferOne('light'),
    dark: inferOne('dark'),
  };
}

export function themeEquals(a: ThemeState, b: ThemeState): boolean {
  if (a.name !== b.name) return false;
  return ALL_KEYS.every(
    (key) =>
      a.colors[key].light === b.colors[key].light &&
      a.colors[key].dark === b.colors[key].dark,
  );
}

export function modeColorsEqual(
  a: ThemeState,
  b: ThemeState,
  mode: Mode,
): boolean {
  return ALL_KEYS.every((key) => a.colors[key][mode] === b.colors[key][mode]);
}

export function withModeColor(
  theme: ThemeState,
  key: TokenKey,
  mode: Mode,
  value: ColorValue,
): ThemeState {
  return {
    ...theme,
    colors: {
      ...theme.colors,
      [key]: {
        ...theme.colors[key],
        [mode]: value,
      },
    },
  };
}

export function withSyncedColor(
  theme: ThemeState,
  key: TokenKey,
  value: ColorValue,
): ThemeState {
  return {
    ...theme,
    colors: {
      ...theme.colors,
      [key]: {
        light: value,
        dark: value,
      },
    },
  };
}

export function withKeysSyncedToMode(
  theme: ThemeState,
  keys: readonly TokenKey[],
  mode: Mode,
): ThemeState {
  let colors = theme.colors;
  let changed = false;
  for (const key of keys) {
    const value = colors[key][mode];
    if (colors[key].light === value && colors[key].dark === value) continue;
    colors = {
      ...colors,
      [key]: {
        light: value,
        dark: value,
      },
    };
    changed = true;
  }
  return changed ? { ...theme, colors } : theme;
}

const NON_STRUCTURE_KEY_SET: ReadonlySet<TokenKey> = new Set(NON_STRUCTURE_KEYS);

export function applyCategoryUpdates(
  theme: ThemeState,
  updates: Partial<Record<TokenKey, Partial<ModeColor>>>,
  options?: { syncs?: ThemeSyncs; mode?: Mode },
): ThemeState {
  let colors = theme.colors;
  let changed = false;
  for (const key of ALL_KEYS) {
    const update = updates[key];
    if (!update) continue;
    const previous = colors[key];
    let next: ModeColor;
    const isSyncedNonStructure =
      NON_STRUCTURE_KEY_SET.has(key) &&
      Boolean(options?.syncs?.[key as NonStructureKey]);
    if (isSyncedNonStructure) {
      const synced =
        (options?.mode ? update[options.mode] : undefined) ??
        update.light ??
        update.dark;
      if (synced === undefined) continue;
      next = {
        light: synced,
        dark: synced,
      };
    } else {
      next = {
        light: update.light !== undefined ? update.light : previous.light,
        dark: update.dark !== undefined ? update.dark : previous.dark,
      };
    }
    if (next.light === previous.light && next.dark === previous.dark) continue;
    colors = { ...colors, [key]: next };
    changed = true;
  }
  return changed ? { ...theme, colors } : theme;
}

export function serializeTheme(theme: ThemeState): string {
  const colors: Record<string, ModeColor> = {};
  for (const key of ALL_KEYS) {
    colors[key] = {
      light: theme.colors[key].light,
      dark: theme.colors[key].dark,
    };
  }
  return JSON.stringify({ name: theme.name, colors }, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readColor(
  value: unknown,
  key: TokenKey,
  mode: Mode,
): ColorValue {
  if (value === null) {
    if (key === 'tabBarBackground') return null;
    throw new Error(`${key}.${mode} 不允许为 null`);
  }
  if (typeof value !== 'string') {
    throw new Error(`${key}.${mode} 必须是 HEX 字符串`);
  }
  if (!IMPORT_HEX_RE.test(value)) {
    throw new Error(`${key}.${mode} 必须是带 # 的 3/6 位 HEX`);
  }
  const normalized = normalizeHex(value);
  if (!normalized) {
    throw new Error(`${key}.${mode} 不是有效的 3/6 位 HEX`);
  }
  return normalized;
}

export function parseImportedTheme(input: string): ThemeState {
  let parsed: unknown = undefined;
  try {
    // 兼容 Windows 记事本 / Excel 等导出的 UTF-8 BOM 前缀。
    parsed = JSON.parse(input.replace(/^\uFEFF/, '')) as unknown;
  } catch {
    throw new Error('JSON 解析失败，请检查粘贴内容是否完整');
  }
  if (!isRecord(parsed)) {
    throw new Error('顶层必须是一个 JSON 对象');
  }

  const extraRootKeys = Object.keys(parsed).filter(
    (key) => key !== 'name' && key !== 'colors',
  );
  if (extraRootKeys.length > 0) {
    throw new Error(`包含多余顶层字段：${extraRootKeys.join(', ')}`);
  }

  const rawName = parsed.name;
  if (typeof rawName !== 'string' || rawName.trim().length === 0) {
    throw new Error('name 必须是非空字符串');
  }

  const colorsInput = parsed.colors;
  if (!isRecord(colorsInput)) {
    throw new Error('缺少 colors 对象');
  }

  const extraColorKeys = Object.keys(colorsInput).filter(
    (key) => !(ALL_KEYS as readonly string[]).includes(key),
  );
  if (extraColorKeys.length > 0) {
    throw new Error(`colors 包含多余键：${extraColorKeys.join(', ')}`);
  }

  const colors = {} as ThemeColors;
  for (const key of ALL_KEYS) {
    const entry = colorsInput[key];
    if (!isRecord(entry)) {
      throw new Error(`缺少 colors.${key}`);
    }
    const extraModes = Object.keys(entry).filter(
      (mode) => mode !== 'light' && mode !== 'dark',
    );
    if (extraModes.length > 0) {
      throw new Error(`colors.${key} 包含多余字段：${extraModes.join(', ')}`);
    }
    colors[key] = {
      light: readColor(entry.light, key, 'light'),
      dark: readColor(entry.dark, key, 'dark'),
    };
  }

  return { name: rawName.trim(), colors };
}

export const THEME_STORAGE_KEY = 'egern-theme-studio:v2';
export const THEME_BACKUP_STORAGE_KEY = 'egern-theme-studio:v2:backup';
export const BACKGROUND_MODES_STORAGE_KEY = 'egern-theme-studio:v2:bg-modes';

const VALID_BACKGROUND_MODES: readonly BackgroundMode[] = [
  'default',
  'groupedBackground',
  'secondaryGroupedBackground',
  'custom',
];

function isBackgroundMode(value: unknown): value is BackgroundMode {
  return (
    typeof value === 'string' &&
    (VALID_BACKGROUND_MODES as readonly string[]).includes(value)
  );
}

export function loadStoredTheme(): ThemeState {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return createPresetTheme();
    return parseImportedTheme(raw);
  } catch {
    // 损坏数据先留一份备份，避免随后防抖自动落盘直接抹掉用户主题。
    if (raw) {
      try {
        window.localStorage.setItem(THEME_BACKUP_STORAGE_KEY, raw);
      } catch {
        // localStorage 写入失败（隐私模式 / 配额）时静默跳过备份。
      }
    }
    return createPresetTheme();
  }
}

export function loadStoredBackgroundModes(theme: ThemeState): BackgroundModes {
  const inferred = inferBackgroundModes(theme);
  try {
    const raw = window.localStorage.getItem(BACKGROUND_MODES_STORAGE_KEY);
    if (!raw) return inferred;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return inferred;
    const resolveMode = (mode: Mode): BackgroundMode => {
      const stored = parsed[mode];
      if (!isBackgroundMode(stored)) return inferred[mode];
      if (
        stored === 'default' &&
        theme.colors.background[mode] !== DEFAULT_BACKGROUND[mode]
      ) {
        return inferred[mode];
      }
      if (
        stored === 'groupedBackground' &&
        theme.colors.background[mode] !== theme.colors.groupedBackground[mode]
      ) {
        return inferred[mode];
      }
      if (
        stored === 'secondaryGroupedBackground' &&
        theme.colors.background[mode] !==
          theme.colors.secondaryGroupedBackground[mode]
      ) {
        return inferred[mode];
      }
      return stored;
    };
    return {
      light: resolveMode('light'),
      dark: resolveMode('dark'),
    };
  } catch {
    return inferred;
  }
}
