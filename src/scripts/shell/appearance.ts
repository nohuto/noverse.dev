import { appearanceSettings } from '../../data/appearance';
import { THEME_SYSTEM } from '../../data/themes';
import { createDraggableDialog } from '../dialogs/draggable';
import './select';
import { storageGet, storageRemove, storageSet } from './storage';
import { setTheme } from './theme';

const root = document.documentElement;
const layer = document.querySelector<HTMLDialogElement>(
  '#appearance-settings-modal',
)!;
const dialog = layer.querySelector<HTMLElement>('#appearance-settings-dialog')!;
const openDialog = createDraggableDialog({
  layer,
  dialog,
  handle: dialog.querySelector<HTMLElement>('.dialog-header')!,
});
const theme = dialog.querySelector<HTMLSelectElement>('#appearance-theme')!;
const settings = appearanceSettings.map((setting) => ({
  ...setting,
  values: setting.values as readonly string[],
  select: dialog.querySelector<HTMLSelectElement>(
    `#appearance-${setting.key}`,
  )!,
}));

const initialValue = (select: HTMLSelectElement) =>
  (
    [...select.options].find((option) => option.defaultSelected) ??
    select.options[0]!
  ).value;

function apply(data: string, values: readonly string[], value: string) {
  if (values.includes(value)) root.dataset[data] = value;
  else delete root.dataset[data];
}

function show(select: HTMLSelectElement, value: string) {
  select.value = value;
  select.dispatchEvent(new Event('value-updated'));
}

function applyStored() {
  for (const { key, data, values, select } of settings) {
    const stored = storageGet(key);
    if (stored === undefined) return;
    apply(data, values, stored ?? '');
    show(select, root.dataset[data] || initialValue(select));
  }
}

const showTheme = () => show(theme, root.dataset.themeSetting || THEME_SYSTEM);

const button = document.querySelector<HTMLButtonElement>(
  '[data-appearance-open]',
)!;
button.addEventListener('click', () => {
  for (const { data, select } of settings)
    show(select, root.dataset[data] || initialValue(select));
  showTheme();
  openDialog({ recenter: true, from: button });
});

for (const { key, data, values, select } of settings)
  select.addEventListener('change', () => {
    storageSet(key, select.value);
    apply(data, values, select.value);
  });
theme.addEventListener('change', () => setTheme(theme.value));
document.addEventListener('theme-change', showTheme);

dialog
  .querySelector('#appearance-settings-reset')!
  .addEventListener('click', () => {
    for (const { key, data, select } of settings) {
      storageRemove(key);
      show(select, initialValue(select));
      delete root.dataset[data];
    }
    setTheme(THEME_SYSTEM);
  });
window.addEventListener('storage', (event) => {
  if (!event.key || settings.some(({ key }) => key === event.key))
    applyStored();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) applyStored();
});
