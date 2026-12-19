import '../shell/select';
import { createDraggableDialog } from '../dialogs/draggable';
import { storageGet, storageRemove, storageSet } from '../shell/storage';
import { fetchText } from './source';
import type { DiffFile, DiffSource } from './types';

type Kind = 'type' | 'globals' | 'pseudocode';
type Selection = Partial<Record<'left' | 'right' | 'module' | 'name', string>>;
type DisplayOptions = {
  leftRelease: string;
  module: string;
  leftFile: DiffFile;
};
type CompareOptions = DisplayOptions & {
  rightRelease: string;
  rightFile: DiffFile;
};

const SOURCES: Record<Kind, () => Promise<{ source: DiffSource }>> = {
  type: () => import('./type-layout-source'),
  globals: () => import('./globals-source'),
  pseudocode: () => import('./pseudocode-source'),
};
const KINDS = Object.keys(SOURCES) as Kind[];
const DIFF_ASSETS = [
  '/main/vendor/highlight-github-dark.min.css',
  '/main/vendor/diff2html.min.css',
  '/main/vendor/highlight.common.min.js',
  '/main/vendor/diff.min.js',
  '/main/vendor/diff2html-ui-base.min.js',
];
const DEFAULT_LEFT_RELEASE = '11-23H2';
const DEFAULT_RIGHT_RELEASE = '11-24H2';
const FONT_STEP_KEY = 'diff-font-step';
const MIN_FONT_STEP = -4;
const MAX_FONT_STEP = 5;
const COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const toKind = (value: string | null | undefined): Kind =>
  KINDS.find((kind) => kind === value) || 'type';

const estimateReleaseRank = (release: string) => {
  const win11 = release.match(/^(\d+)-(\d{2})H([12])$/i);
  if (win11)
    return (
      Number(win11[1]) * 100000 +
      (2000 + Number(win11[2])) * 10 +
      Number(win11[3])
    );
  const win10 = release.match(/^(\d{2})H([12])$/i);
  if (win10) return (2000 + Number(win10[1])) * 10 + Number(win10[2]);
  return /^\d{4}$/.test(release) ? Number(release) : Number.NEGATIVE_INFINITY;
};

const compareReleaseNames = (left: string, right: string) =>
  estimateReleaseRank(right) - estimateReleaseRank(left) ||
  COLLATOR.compare(right, left);

const assets = new Map<
  string,
  { element: HTMLElement; loading: Promise<void> }
>();

const loadAsset = (url: string, index: number) => {
  const cached = assets.get(url);
  if (cached) return cached.loading;
  const element = url.endsWith('.css')
    ? Object.assign(document.createElement('link'), {
        rel: 'stylesheet',
        href: url,
      })
    : Object.assign(document.createElement('script'), {
        src: url,
        async: false,
      });
  const next = DIFF_ASSETS.slice(index + 1)
    .map((path) => assets.get(path)?.element)
    .find(Boolean);
  const loading = new Promise<void>((resolve, reject) => {
    element.onload = () => resolve();
    element.onerror = () => {
      assets.delete(url);
      element.remove();
      reject(new Error('Couldn’t load diff assets'));
    };
    document.head.insertBefore(element, next ?? null);
  });
  assets.set(url, { element, loading });
  return loading;
};

const ensureDiffAssets = () => Promise.all(DIFF_ASSETS.map(loadAsset));

const replaceOptions = (
  select: HTMLSelectElement,
  options: string[],
  preferred: string,
  { virtual = false } = {},
) => {
  select.replaceChildren();
  const selected = options.includes(preferred) ? preferred : options[0] || '';
  (virtual ? (selected ? [selected] : []) : options).forEach((value) => {
    select.append(new Option(value, value));
  });
  if (selected) select.value = selected;
  select.dispatchEvent(
    new CustomEvent('options-updated', {
      detail: { options: virtual ? options : null },
    }),
  );
  return selected;
};

const buildNoChangePatch = (
  leftLabel: string,
  rightLabel: string,
  source: string,
) => {
  const lines = source ? source.replace(/\n$/, '').split('\n') : [];
  const start = lines.length > 0 ? 1 : 0;
  return [
    '===================================================================',
    `--- ${leftLabel}`,
    `+++ ${rightLabel}`,
    `@@ -${start},${lines.length} +${start},${lines.length} @@`,
    ...lines.map((line) => ` ${line}`),
    '',
  ].join('\n');
};

const colorScheme = () =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

const clampFontStep = (value: string | number) => {
  const parsed = Math.round(Number.parseFloat(String(value)));
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(Math.max(parsed, MIN_FONT_STEP), MAX_FONT_STEP);
};

const fileLabel = (release: string, module: string, file: DiffFile) =>
  `${release}/${module}/${file.fileName}`;

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const root = byId('diff-app');
const leftSelect = byId<HTMLSelectElement>('diff-left-release');
const rightSelect = byId<HTMLSelectElement>('diff-right-release');
const moduleSelect = byId<HTMLSelectElement>('diff-module');
const nameSelect = byId<HTMLSelectElement>('diff-name');
const nameLabel = byId('diff-name-label');
const kindButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>(
    '#diff-kind-toggle button[data-kind]',
  ),
);
const displayButton = byId<HTMLButtonElement>('diff-display');
const runButton = byId<HTMLButtonElement>('diff-run');
const viewTools = byId('diff-view-tools');
const fontDecreaseButton = byId<HTMLButtonElement>('diff-font-decrease');
const fontIncreaseButton = byId<HTMLButtonElement>('diff-font-increase');
const viewButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>(
    '#diff-view-mode .bindiff-view-button',
  ),
);
const swapButton = byId('diff-swap');
const settingsButton = byId<HTMLButtonElement>('diff-settings');
const maximizeButton = byId('diff-maximize');
const output = byId('diff-output');
const links = byId('diff-links');
const leftLink = byId<HTMLAnchorElement>('diff-left-link');
const rightLink = byId<HTMLAnchorElement>('diff-right-link');
const settingsModal = byId<HTMLDialogElement>('diff-settings-modal');
const settingsBody = byId('diff-settings-body');
const settingsClose = byId('diff-settings-close');

let activeKind: Kind = 'type';
let activeSource: DiffSource = null!;
let leftFiles = new Map<string, DiffFile>();
let rightFiles = new Map<string, DiffFile>();
let pendingKind: { kind: Kind } | undefined;
let sourceRequest: AbortController | undefined;
let loadingList = false;
let listToken = 0;
let currentViewMode = 'side-by-side';
let currentFontStep = 0;
let isMaximized = false;
let restoreScrollY = 0;
let lastRender:
  | null
  | { kind: Kind; single: true; leftSource: string; options: DisplayOptions }
  | {
      kind: Kind;
      single: false;
      leftSource: string;
      rightSource: string;
      options: CompareOptions;
    } = null;
const selectionMemory = new Map<Kind, Selection>();
const openSettingsDialog = createDraggableDialog({
  layer: settingsModal,
  dialog: byId('diff-settings-dialog'),
  handle: byId('diff-settings-header'),
});

const updateBusy = () => {
  const busy = Boolean(pendingKind || loadingList || sourceRequest);
  root.setAttribute('aria-busy', String(busy));
};

const cancelSource = () => {
  sourceRequest?.abort();
  sourceRequest = undefined;
};

const startListLoad = () => {
  cancelSource();
  loadingList = true;
  leftFiles = new Map();
  rightFiles = new Map();
  updateBusy();
  displayButton.disabled = runButton.disabled = true;
  return ++listToken;
};

const finishListLoad = (currentToken: number) => {
  if (currentToken !== listToken) return;
  loadingList = false;
  updateBusy();
};

const setMaximized = (maximized: boolean) => {
  if (isMaximized === maximized) return;
  if (maximized) restoreScrollY = window.scrollY;
  isMaximized = maximized;
  root.classList.toggle('bindiff-maximized', maximized);
  document.body.classList.toggle('bindiff-maximized', maximized);
  maximizeButton.setAttribute('aria-pressed', String(maximized));
  maximizeButton.setAttribute(
    'aria-label',
    maximized ? 'Restore size' : 'Maximize',
  );
  maximizeButton.title = maximized ? '' : 'Maximize';
  if (maximized) {
    maximizeButton.dataset.tip = 'Esc';
    maximizeButton.setAttribute('aria-keyshortcuts', 'Escape');
  } else {
    delete maximizeButton.dataset.tip;
    maximizeButton.removeAttribute('aria-keyshortcuts');
    window.scrollTo(0, restoreScrollY);
    if (root.contains(document.activeElement))
      document.activeElement?.scrollIntoView({ block: 'nearest' });
  }
};

const setFontStep = (step: string | number, { persist = true } = {}) => {
  currentFontStep = clampFontStep(step);
  if (currentFontStep)
    output.style.setProperty(
      '--bindiff-font-size',
      `calc(var(--font-size-code) + ${currentFontStep}px)`,
    );
  else output.style.removeProperty('--bindiff-font-size');
  fontDecreaseButton.disabled = currentFontStep <= MIN_FONT_STEP;
  fontIncreaseButton.disabled = currentFontStep >= MAX_FONT_STEP;
  if (!persist) return;
  if (currentFontStep) storageSet(FONT_STEP_KEY, String(currentFontStep));
  else storageRemove(FONT_STEP_KEY);
};

const setResultUi = (visible: boolean, comparison = visible) => {
  links.hidden = !visible;
  root.classList.toggle('bindiff-display-result', visible && !comparison);
  viewTools.hidden = swapButton.hidden = visible && !comparison;
  if (!visible) setMaximized(false);
};

const clearResult = () => {
  output.classList.remove('bindiff-single-source');
  output.replaceChildren();
  setResultUi(false);
  lastRender = null;
};

const showError = (message: string, error?: unknown) => {
  if (error !== undefined) console.error(error);
  clearResult();
  const notice = document.createElement('p');
  notice.className = 'bindiff-error';
  notice.setAttribute('role', 'alert');
  notice.textContent = message;
  output.append(notice);
};

const readUrlState = () => {
  const params = new URLSearchParams(location.search);
  return {
    kind: toKind(params.get('kind')),
    left: params.get('left') || '',
    right: params.get('right') || '',
    module: params.get('module') || '',
    name: params.get('name') || '',
    mode: params.get('mode') || '',
  };
};

const currentSelection = () => ({
  left: leftSelect.value,
  right: rightSelect.value,
  module: moduleSelect.value,
  name: nameSelect.value,
});

const updateUrl = ({ modeOnly = false } = {}) => {
  const url = new URL(location.href);
  if (!modeOnly) {
    url.searchParams.set('kind', activeKind);
    for (const [key, value] of Object.entries(currentSelection()))
      url.searchParams.set(key, value);
  }
  url.searchParams.set('mode', currentViewMode);
  history.replaceState(history.state, '', url);
};

const rememberSelection = () => {
  selectionMemory.set(activeKind, currentSelection());
};

const setKind = (kind: Kind, source: DiffSource) => {
  if (nameSelect.value) rememberSelection();
  activeSource = source;
  activeKind = kind;
  settingsButton.disabled = false;
  const nameText =
    kind === 'pseudocode' ? 'Function' : kind === 'globals' ? 'Global' : 'Type';
  nameLabel.textContent = nameText;
  kindButtons.forEach((button) => {
    const active = button.dataset.kind === kind;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
};

const setViewMode = (mode: string | undefined) => {
  currentViewMode = mode === 'line-by-line' ? 'line-by-line' : 'side-by-side';
  viewButtons.forEach((button) => {
    const active = button.dataset.mode === currentViewMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
};

const setLinks = (leftFile: DiffFile, rightFile: DiffFile | null = null) => {
  leftLink.href = activeSource.blobUrl(
    leftSelect.value,
    moduleSelect.value,
    leftFile,
  );
  rightLink.hidden = !rightFile;
  if (rightFile)
    rightLink.href = activeSource.blobUrl(
      rightSelect.value,
      moduleSelect.value,
      rightFile,
    );
};

const applyRenderedTheme = () => {
  const scheme = `d2h-${colorScheme()}-color-scheme`;
  output.querySelectorAll('.d2h-wrapper').forEach((wrapper) => {
    wrapper.classList.remove(
      'd2h-light-color-scheme',
      'd2h-dark-color-scheme',
      'd2h-auto-color-scheme',
    );
    wrapper.classList.add(scheme);
  });
};

const applyHeaderFormatting = () => {
  output.querySelectorAll('.d2h-file-name').forEach((node) => {
    node.textContent = (node.textContent || '').replace(/→/g, '->');
  });
  output
    .querySelectorAll('.d2h-file-name-wrapper .d2h-icon')
    .forEach((icon) => icon.remove());
};

const highlightBlockComments = () => {
  if (!activeSource.highlightBlockComments) return;
  output
    .querySelectorAll('.d2h-file-side-diff, .d2h-file-diff')
    .forEach((container) => {
      let inBlockComment = false;
      container.querySelectorAll('.d2h-code-line-ctn').forEach((line) => {
        const text = line.textContent || '';
        const start = text.indexOf('/*');
        const end = text.indexOf('*/');
        if (inBlockComment || start !== -1)
          line.classList.add('hljs-comment', 'bindiff-comment-line');
        if (inBlockComment && end !== -1) inBlockComment = false;
        else if (!inBlockComment && start !== -1 && !(end > start))
          inBlockComment = true;
      });
    });
};

const drawPatch = (patch: string, mode: string) => {
  new window.Diff2HtmlUI(
    output,
    patch.replace(/^(---|\+\+\+) ([^\n\t]+)\t$/gm, '$1 $2'),
    {
      drawFileList: false,
      matching: 'lines',
      outputFormat: mode,
      colorScheme: colorScheme(),
      synchronisedScroll: true,
      highlight: true,
      fileListToggle: false,
      fileContentToggle: false,
      stickyFileHeaders: true,
      renderNothingWhenEmpty: false,
    },
    window.hljs,
  ).draw();
  applyHeaderFormatting();
  highlightBlockComments();
  applyRenderedTheme();
};

const renderCompare = (
  leftSource: string,
  rightSource: string,
  options: CompareOptions,
) => {
  output.classList.remove('bindiff-single-source');
  const { leftText, rightText, context } = activeSource.preparePair(
    leftSource,
    rightSource,
    options.leftFile,
  );
  const leftLabel = fileLabel(
    options.leftRelease,
    options.module,
    options.leftFile,
  );
  const rightLabel = fileLabel(
    options.rightRelease,
    options.module,
    options.rightFile,
  );
  drawPatch(
    leftText === rightText
      ? buildNoChangePatch(leftLabel, rightLabel, leftText)
      : window.Diff.createTwoFilesPatch(
          leftLabel,
          rightLabel,
          leftText,
          rightText,
          '',
          '',
          { context },
        ),
    currentViewMode,
  );
};

const renderDisplay = (source: string, options: DisplayOptions) => {
  output.classList.add('bindiff-single-source');
  const label = fileLabel(
    options.leftRelease,
    options.module,
    options.leftFile,
  );
  drawPatch(
    buildNoChangePatch(
      label,
      label,
      activeSource.prepareSingle(source, options.leftFile),
    ),
    'line-by-line',
  );
};

const rerender = () => {
  if (!lastRender || lastRender.kind !== activeKind) return;
  if (lastRender.single)
    renderDisplay(lastRender.leftSource, lastRender.options);
  else
    renderCompare(
      lastRender.leftSource,
      lastRender.rightSource,
      lastRender.options,
    );
  setResultUi(true, !lastRender.single);
};

const clearNames = () => replaceOptions(nameSelect, [], '', { virtual: true });

const refreshNames = async (preferredName = '') => {
  const left = leftSelect.value;
  const right = rightSelect.value;
  const module = moduleSelect.value;
  if (!left || !right || !module) return false;
  const currentToken = startListLoad();
  try {
    const [leftList, rightList] = await Promise.all([
      activeSource.listNames(left, module),
      activeSource.listNames(right, module),
    ]);
    if (currentToken !== listToken) return false;
    leftFiles = new Map(leftList.map((file) => [file.name, file]));
    rightFiles = new Map(rightList.map((file) => [file.name, file]));
    const names = leftList.map((file) => file.name).sort(COLLATOR.compare);
    const latest = nameSelect.value || preferredName;
    const selected = replaceOptions(nameSelect, names, latest, {
      virtual: true,
    });
    displayButton.disabled = names.length === 0;
    runButton.disabled = !rightFiles.has(selected);
    return true;
  } catch (error) {
    if (currentToken === listToken) {
      clearNames();
      selectionMemory.set(activeKind, {
        ...currentSelection(),
        name: preferredName,
      });
      if (!preferredName) updateUrl();
      showError('Couldn’t load file names. Please try again.', error);
    }
    return false;
  } finally {
    finishListLoad(currentToken);
  }
};

const refreshModules = async (preferredModule = '', preferredName = '') => {
  const left = leftSelect.value;
  const right = rightSelect.value;
  if (!left || !right) return false;
  const currentToken = startListLoad();
  try {
    const [leftModules, rightModules] = await Promise.all([
      activeSource.listModules(left),
      activeSource.listModules(right),
    ]);
    if (currentToken !== listToken) return false;
    const modules = leftModules
      .filter((module) => rightModules.includes(module))
      .sort(COLLATOR.compare);
    replaceOptions(
      moduleSelect,
      modules,
      preferredModule || activeSource.defaultModule,
    );
    if (!modules.length) {
      clearNames();
      return true;
    }
    return await refreshNames(preferredName);
  } catch (error) {
    if (currentToken === listToken) {
      replaceOptions(moduleSelect, [], '');
      clearNames();
      updateUrl();
      showError('Couldn’t load modules. Please try again.', error);
    }
    return false;
  } finally {
    finishListLoad(currentToken);
  }
};

const refreshReleases = async (preferred: Selection) => {
  const currentToken = startListLoad();
  clearResult();
  for (const select of [leftSelect, rightSelect, moduleSelect])
    replaceOptions(select, [], '');
  clearNames();
  try {
    const releases = [...(await activeSource.listReleases())].sort(
      compareReleaseNames,
    );
    if (currentToken !== listToken || !releases.length) return;
    const pick = (...candidates: (string | undefined)[]) =>
      candidates.find((release) => release && releases.includes(release));
    const left = pick(preferred.left, DEFAULT_LEFT_RELEASE) || releases[0]!;
    const right =
      pick(preferred.right) ||
      (left !== DEFAULT_RIGHT_RELEASE && pick(DEFAULT_RIGHT_RELEASE)) ||
      releases.find((release) => release !== left) ||
      left;
    replaceOptions(leftSelect, releases, left);
    replaceOptions(rightSelect, releases, right);
    await refreshModules(preferred.module, preferred.name);
  } catch (error) {
    if (currentToken === listToken)
      showError('Couldn’t load builds. Please try again.', error);
  } finally {
    finishListLoad(currentToken);
  }
};

async function runSource(mode: 'display' | 'compare') {
  const name = nameSelect.value;
  const leftFile = leftFiles.get(name);
  const rightFile = mode === 'compare' ? rightFiles.get(name) : undefined;
  if (!leftFile || (mode === 'compare' && !rightFile)) return;
  const options = {
    leftRelease: leftSelect.value,
    module: moduleSelect.value,
    leftFile,
  };
  cancelSource();
  const request = new AbortController();
  sourceRequest = request;
  updateBusy();
  try {
    const [leftSource, rightSource] = await Promise.all([
      fetchText(leftFile.downloadUrl, request.signal),
      rightFile && fetchText(rightFile.downloadUrl, request.signal),
      ensureDiffAssets(),
    ]);
    if (request !== sourceRequest) return;
    lastRender =
      rightFile && rightSource !== undefined
        ? {
            kind: activeKind,
            single: false,
            leftSource,
            rightSource,
            options: { ...options, rightRelease: rightSelect.value, rightFile },
          }
        : { kind: activeKind, single: true, leftSource, options };
    rerender();
    setLinks(leftFile, rightFile);
    rememberSelection();
    updateUrl();
  } catch (error) {
    if (request !== sourceRequest) return;
    request.abort();
    showError(
      mode === 'compare'
        ? 'Couldn’t compare these files. Please try again.'
        : 'Couldn’t display this file. Please try again.',
      error,
    );
  } finally {
    if (request === sourceRequest) {
      sourceRequest = undefined;
      updateBusy();
    }
  }
}

const renderSettings = () => {
  const values = activeSource.readSettings();
  settingsBody.replaceChildren(
    ...activeSource.settings.map(({ key, label }) => {
      const row = document.createElement('label');
      row.className = 'settings-row';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = key;
      input.checked = values[key]!;
      const text = document.createElement('span');
      text.textContent = label;
      row.append(input, text);
      return row;
    }),
  );
};

const selectKind = async (kind: Kind, initial = false) => {
  if (pendingKind?.kind === kind) return;
  if (
    activeSource &&
    kind === activeKind &&
    (nameSelect.value || loadingList)
  ) {
    pendingKind = undefined;
    settingsButton.disabled = false;
    updateBusy();
    return;
  }
  const request = { kind };
  pendingKind = request;
  settingsButton.disabled = true;
  updateBusy();
  try {
    const { source } = await SOURCES[kind]();
    if (pendingKind !== request) return;
    setKind(kind, source);
  } catch (error) {
    if (pendingKind !== request) return;
    pendingKind = undefined;
    settingsButton.disabled = !activeSource;
    updateBusy();
    showError(
      initial
        ? 'Couldn’t load the diff explorer. Please reload the page.'
        : 'Couldn’t load this source. Please try again.',
      error,
    );
    return;
  }
  pendingKind = undefined;
  await refreshReleases(selectionMemory.get(kind) || {});
  if (!initial && kind === activeKind && !loadingList) updateUrl();
};

kindButtons.forEach((button) => {
  button.addEventListener('click', () =>
    selectKind(toKind(button.dataset.kind)),
  );
});

[leftSelect, rightSelect, moduleSelect].forEach((select) =>
  select.addEventListener('change', async () => {
    clearResult();
    const loaded =
      select === moduleSelect
        ? await refreshNames()
        : await refreshModules(moduleSelect.value);
    if (loaded) updateUrl();
  }),
);
nameSelect.addEventListener('change', () => {
  cancelSource();
  runButton.disabled = !rightFiles.has(nameSelect.value);
  updateBusy();
  clearResult();
  rememberSelection();
  updateUrl();
});
displayButton.addEventListener('click', () => runSource('display'));
runButton.addEventListener('click', () => runSource('compare'));
fontDecreaseButton.addEventListener('click', () =>
  setFontStep(currentFontStep - 1),
);
fontIncreaseButton.addEventListener('click', () =>
  setFontStep(currentFontStep + 1),
);
swapButton.addEventListener('click', async () => {
  [leftSelect.value, rightSelect.value] = [rightSelect.value, leftSelect.value];
  for (const select of [leftSelect, rightSelect])
    select.dispatchEvent(new Event('value-updated'));
  if (await refreshModules(moduleSelect.value)) {
    updateUrl();
    if (runButton.disabled) clearResult();
    else await runSource('compare');
  }
});
viewButtons.forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.mode === currentViewMode) return;
    setViewMode(button.dataset.mode);
    updateUrl({ modeOnly: !activeSource || loadingList });
    rerender();
  });
});
settingsButton.addEventListener('click', () => {
  renderSettings();
  openSettingsDialog({
    initialFocus: settingsClose,
    recenter: true,
    from: settingsButton,
  });
});
settingsBody.addEventListener('change', () => {
  activeSource.writeSettings(
    Object.fromEntries(
      Array.from(
        settingsBody.querySelectorAll<HTMLInputElement>('input'),
        (input) => [input.name, input.checked],
      ),
    ),
  );
  rerender();
});
byId('diff-settings-reset').addEventListener('click', () => {
  activeSource.resetSettings();
  renderSettings();
  rerender();
});
maximizeButton.addEventListener('click', () => setMaximized(!isMaximized));
document.addEventListener('keydown', (event) => {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    !isMaximized ||
    document.querySelector('dialog[open]')
  )
    return;
  event.preventDefault();
  setMaximized(false);
});
document.addEventListener('theme-change', () => {
  if (lastRender) applyRenderedTheme();
});

setFontStep(storageGet(FONT_STEP_KEY) ?? 0, { persist: false });
const initialState = readUrlState();
selectionMemory.set(initialState.kind, initialState);
setViewMode(initialState.mode);
void selectKind(initialState.kind, true);
