import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** 'light' | 'dark' | 'system'. The resolved theme is applied as a `dark` class on <html>. */
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export const resolveTheme = (pref) => (pref === 'system' ? (media?.matches ? 'dark' : 'light') : pref);

function apply(pref, animate) {
  const root = document.documentElement;
  const dark = resolveTheme(pref) === 'dark';
  if (animate) {
    root.classList.add('theme-transition');
    setTimeout(() => root.classList.remove('theme-transition'), 250);
  }
  root.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1120' : '#ffffff');
}

export const useTheme = create(
  persist(
    (set, get) => ({
      theme: 'system',
      setTheme: (theme) => {
        set({ theme });
        apply(theme, true);
      },
      /** Header button: flip between light and dark (leaves "system" mode). */
      toggle: () => get().setTheme(resolveTheme(get().theme) === 'dark' ? 'light' : 'dark'),
    }),
    { name: 'teamflow-theme', onRehydrateStorage: () => (s) => s && apply(s.theme, false) }
  )
);

// Follow OS changes while in "system" mode.
media?.addEventListener('change', () => useTheme.getState().theme === 'system' && apply('system', true));

/** Resolved theme ('light' | 'dark') as a reactive value. */
export function useResolvedTheme() {
  const theme = useTheme((s) => s.theme);
  return resolveTheme(theme);
}
