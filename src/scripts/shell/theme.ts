import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  THEME_KEY,
  THEME_SYSTEM,
  lightThemes,
  themes,
} from '../../data/themes';
import { storageGet, storageSet } from './storage';

const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: light)');
const themeOptions =
  root.dataset.themeOptions?.split(' ') ?? themes.map(([value]) => value);

function applyTheme(setting: string) {
  const selected = themeOptions.includes(setting) ? setting : THEME_SYSTEM;
  const palette =
    selected === THEME_SYSTEM
      ? system.matches
        ? DEFAULT_LIGHT_THEME
        : DEFAULT_DARK_THEME
      : selected;
  const isLight = lightThemes.has(palette);
  root.dataset.themeSetting = selected;
  root.dataset.theme = isLight ? 'light' : 'dark';
  const themeColor = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (themeColor)
    themeColor.content = getComputedStyle(root)
      .getPropertyValue(themeColor.dataset.background || '--bg')
      .trim();
  document
    .querySelectorAll<HTMLElement>('[data-theme-toggle]')
    .forEach((button) => {
      button.setAttribute(
        'aria-label',
        `Switch to ${isLight ? 'dark' : 'light'} theme`,
      );
    });
  document.dispatchEvent(new Event('theme-change'));
  return selected;
}

export function setTheme(setting: string) {
  storageSet(THEME_KEY, applyTheme(setting));
}

applyTheme(storageGet(THEME_KEY) || root.dataset.themeSetting || THEME_SYSTEM);
document.querySelectorAll('[data-theme-toggle]').forEach((button) =>
  button.addEventListener('click', () => {
    const light = root.dataset.theme !== 'light';
    if (light === system.matches) setTheme(THEME_SYSTEM);
    else setTheme(light ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME);
  }),
);
system.addEventListener('change', () => {
  if (root.dataset.themeSetting === THEME_SYSTEM) applyTheme(THEME_SYSTEM);
});
const restoreTheme = () => {
  const stored = storageGet(THEME_KEY);
  if (stored !== undefined) applyTheme(stored ?? THEME_SYSTEM);
};
window.addEventListener('storage', (event) => {
  if (!event.key || event.key === THEME_KEY) restoreTheme();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) restoreTheme();
});
