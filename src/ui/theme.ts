import { useCallback, useEffect, useState } from 'react';

/** 'system' follows the operating system; the others pin the theme. */
export type ThemeChoice = 'light' | 'dark' | 'system';

/** Also read by public/theme.js before first paint. */
export const THEME_KEY = 'vision-studio.theme';

export function readTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    const preference = document.documentElement.dataset.themePreference;
    return preference === 'light' || preference === 'dark' ? preference : 'system';
  }
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Sets `data-theme` on <html> to "light" or "dark" ("system" is resolved here). Tokens live in src/tokens.css. */
export function applyTheme(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia(DARK_QUERY).matches);
  const { dataset } = document.documentElement;
  dataset.themePreference = choice;
  dataset.theme = dark ? 'dark' : 'light';
}

/** Current theme choice, persisted per browser. "System" follows the operating system live. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  useEffect(() => { applyTheme(choice); }, [choice]);
  const update = useCallback((next: ThemeChoice) => {
    try {
      if (next === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch { /* storage is optional */ }
    setChoice(next);
  }, []);
  return [choice, update];
}

/** A boolean UI preference remembered per browser (sidebar collapsed and the like). */
export function useStoredFlag(key: string, initial = false): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? initial : stored === '1';
    } catch {
      return initial;
    }
  });
  const update = useCallback((next: boolean) => {
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* storage is optional */ }
    setValue(next);
  }, [key]);
  return [value, update];
}
