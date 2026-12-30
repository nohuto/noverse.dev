import { makeDraggable } from '../dialogs/draggable';
import { copyText, emailAddress } from '../shell/clipboard';
import { storageSet } from '../shell/storage';
import { isInteractiveTarget } from '../shell/typing-target';
import { setTheme } from '../shell/theme';
import { directories, resolvePath } from './paths';
import { completeCommand, parseCommand } from './commands';
import { initFloatingTool } from './tool';
import { backgrounds, BG_KEY, themes, THEME_SYSTEM } from '../../data/themes';
import { withZenMode } from '../../utils/zen-mode';

const TIMESTAMP_REFRESH_MS = 60_000;
const consoleHistory: string[] = [];
let consoleHistoryIndex = 0;
let draft = '';
let consoleAnimationCleanup: (() => void) | null = null;
let consoleAnimationRequest = 0;

const ASCII_ART = [
  '  \\  |                                    ',
  '   \\ |   _ \\ \\ \\   /  _ \\   __|  __|   _ \\',
  ' |\\  |  (   | \\ \\ /   __/  |   \\__ \\   __/',
  '_| \\_| \\___/   \\_/  \\___| _|   ____/ \\___|',
];

const GITHUB_URL = 'https://github.com/nohuto';
const DISCORD_URL = 'https://discord.noverse.dev';

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(Math.max(min, value), max);

function stopConsoleAnimation() {
  consoleAnimationRequest++;
  if (!consoleAnimationCleanup) return;
  consoleAnimationCleanup();
  consoleAnimationCleanup = null;
}

function initConsoleWindow() {
  const windowEl = document.getElementById('console-window')!;
  const handle = document.getElementById('console-drag')!;
  const parent = windowEl.parentElement!;
  let floatingStyles: string | null = null;
  let dragged = false;

  const isFloating = () => getComputedStyle(windowEl).position === 'absolute';

  const place = (left: number, top: number) => {
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    const x = clampNumber(left, 0, Math.max(0, width - windowEl.offsetWidth));
    const y = clampNumber(top, 0, Math.max(0, height - windowEl.offsetHeight));
    Object.assign(windowEl.style, {
      inset: 'auto',
      margin: '0',
      left: `${x}px`,
      top: `${y}px`,
      maxWidth: `${width - x}px`,
      maxHeight: `${height - y}px`,
    });
  };

  new ResizeObserver(() => {
    if (!isFloating()) {
      floatingStyles ??= windowEl.style.cssText;
      windowEl.style.cssText = '';
      return;
    }
    if (floatingStyles !== null) {
      windowEl.style.cssText = floatingStyles;
      floatingStyles = null;
    }
    if (dragged) return place(windowEl.offsetLeft, windowEl.offsetTop);
    windowEl.style.maxWidth = windowEl.style.maxHeight = '';
    place(
      (parent.clientWidth - windowEl.offsetWidth) / 2,
      (parent.clientHeight - windowEl.offsetHeight) / 2,
    );
  }).observe(parent);

  makeDraggable({
    dialog: windowEl,
    handle,
    position: place,
    enabled: isFloating,
    onStart: () => {
      dragged = true;
    },
  });
  return isFloating;
}

function initConsole() {
  const consoleRoot = document.getElementById('console')!;
  const output = document.getElementById('console-output')!;
  const lines = document.getElementById('console-lines')!;
  const form = document.getElementById('console-form') as HTMLFormElement;
  const input = document.getElementById(
    'console-command',
  ) as HTMLTextAreaElement;
  const preview = document.getElementById('console-preview')!;

  const isFloating = initConsoleWindow();

  const prompt = consoleRoot.querySelector('.console-prompt')!.textContent;
  form.style.setProperty('--console-prompt-indent', `${prompt.length + 1}ch`);
  const timestampEl = document.getElementById('console-timestamp')!;
  let caretRaf = 0;
  const typedBeforeCaret = document.createTextNode('');
  const typedAfterCaret = document.createTextNode('');
  const caret = document.createElement('span');
  caret.className = 'console-block-cursor';
  const suggestion = document.createElement('span');
  suggestion.className = 'console-suggestion';
  preview.replaceChildren(typedBeforeCaret, caret, typedAfterCaret, suggestion);

  const setInputActive = (active: boolean) => {
    consoleRoot.dataset.inputActive = active ? 'true' : 'false';
  };

  const outputHasSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString())
      return false;
    return (
      output.contains(selection.anchorNode) ||
      output.contains(selection.focusNode)
    );
  };

  const updateTimestamp = () => {
    const now = new Date();
    const day = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
    }).format(now);
    const time = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(now);
    timestampEl.textContent = `${day} at ${time}`;
  };

  const scrollToBottom = () => {
    output.scrollTop = output.scrollHeight;
  };

  const getCompletion = () =>
    completeCommand(input.value, {
      dirs: directories,
      commandNames,
      themeNames,
      backgroundNames,
    });

  const updatePreview = (value: string, pos: number) => {
    const completion = pos === value.length ? getCompletion() : '';
    const hint =
      completion !== value && completion.startsWith(value)
        ? completion.slice(value.length)
        : '';
    const code = value.codePointAt(pos);
    const next = code === undefined ? '' : String.fromCodePoint(code);
    const onChar = next !== '' && next !== '\n';
    typedBeforeCaret.nodeValue = value.slice(0, pos);
    caret.textContent = onChar ? next : hint[0] || ' ';
    caret.classList.toggle('console-suggestion', !onChar && hint !== '');
    typedAfterCaret.nodeValue = value.slice(onChar ? pos + next.length : pos);
    suggestion.textContent = hint.slice(1);
  };

  const updateCaret = () => updatePreview(input.value, input.selectionStart);

  const scheduleCaretUpdate = () => {
    if (caretRaf) return;
    caretRaf = requestAnimationFrame(() => {
      caretRaf = 0;
      updateCaret();
    });
  };

  const addLine = (content: string | Node, className = '') => {
    const line = document.createElement('div');
    line.className = className ? `console-line ${className}` : 'console-line';
    line.append(content);
    lines.append(line);
    return line;
  };

  const addLineParts = (parts: { text: string; className?: string }[]) => {
    const fragment = document.createDocumentFragment();
    parts.forEach((part) => {
      const isUrl = part.text.startsWith('https://');
      const node = document.createElement(isUrl ? 'a' : 'span');
      node.textContent = part.text;
      if (part.className) node.className = part.className;
      if (node instanceof HTMLAnchorElement) {
        node.href = part.text;
        node.target = '_blank';
        node.rel = 'noreferrer';
        node.classList.add('link');
      }
      fragment.append(node);
    });
    addLine(fragment);
  };

  const addIndentedLines = (items: readonly string[]) =>
    items.forEach((item) => addLine(`  ${item}`));

  const parseAnimationDimension = (value: string | undefined) => {
    if (!value) return null;
    return Number(value.match(/^(\d{1,5})(?:px)?$/i)?.[1]) || Number.NaN;
  };

  const startTrippyAnimation = async (
    requestedWidth: number | null = null,
    requestedHeight: number | null = null,
  ) => {
    stopConsoleAnimation();
    const request = consoleAnimationRequest;
    try {
      const { startTerminalAnimation } = await import('./animation');
      if (request !== consoleAnimationRequest) return;
      consoleAnimationCleanup = startTerminalAnimation(
        { output, form, isFloating, addNodeLine: addLine, scrollToBottom },
        requestedWidth,
        requestedHeight,
      );
    } catch (error) {
      if (request !== consoleAnimationRequest) return;
      console.error(error);
      addLine('animation unavailable', 'muted');
    }
  };

  const addKeyValueLines = (entries: [string, string][]) => {
    const width = entries.reduce((max, [key]) => Math.max(max, key.length), 0);
    entries.forEach(([key, value]) => {
      addLineParts([
        { text: `  ${key.padEnd(width + 2)}` },
        { text: value, className: 'console-comment' },
      ]);
    });
  };

  const openBitmaskTool = initFloatingTool(
    'bitmask',
    async (layer) => (await import('./bitmask')).create(layer),
    () => addLine('Tool unavailable. Please try again.', 'muted'),
  );

  const themeNames: readonly string[] = themes.map(([value]) => value);
  const backgroundNames: readonly string[] = backgrounds;

  const commands: Record<string, (args: string[]) => void | Promise<void>> = {
    help: () => {
      addLine('commands:');
      addKeyValueLines([
        ['help', 'show this command list'],
        ['about', 'about me + links'],
        ['contact', 'email + discord'],
        ['github', 'redirection to profile'],
        ['discord', 'redirection to server'],
        ['bitmask', '64 bit bitmask calculator'],
        ['bg', 'list background names'],
        ['bg <name>', 'set background'],
        ['themes', 'list theme names'],
        ['theme <name>', 'set theme'],
        ['ascii', 'print the banner'],
        ['animation [x y]', 'some cool animation (x,y = pixels)'],
      ]);
    },
    about: () => {
      addLine('about:');
      addKeyValueLines([
        ['name', 'nohuto (Discord: ".nohuto", 836853057235976232)'],
        ['proprietor', 'Noverse'],
        ['github', GITHUB_URL],
        ['discord', DISCORD_URL],
      ]);
    },
    bitmask: openBitmaskTool,
    contact: async () => {
      const copied = await copyText(emailAddress());
      addLine('contact:');
      addKeyValueLines([
        [
          'email',
          copied
            ? 'copied to the clipboard'
            : 'copy failed, use the email icon on noverse.dev',
        ],
        ['discord', DISCORD_URL],
      ]);
    },
    github: () => {
      location.href = GITHUB_URL;
    },
    discord: () => {
      location.href = DISCORD_URL;
    },
    ascii: () => {
      ASCII_ART.forEach((line) => addLine(line, 'art'));
    },
    ls: () => {
      addLine(directories.join('  '), 'muted');
    },
    pwd: () => {
      addLine('~/terminal');
    },
    cd: (args) => {
      const target = args.join(' ');
      const path = resolvePath(target);
      if (!path) addLine(`cd: no such directory: ${target}`, 'muted');
      else if (path !== '/terminal/')
        location.href = withZenMode(path, new URL(location.href));
    },
    themes: () => {
      addLine('themes:', 'muted');
      addIndentedLines(themeNames);
    },
    bg: (args) => {
      if (!args.length) {
        addLine(`current bg: ${document.documentElement.dataset.bg}`);
        addLine('backgrounds:', 'muted');
        addIndentedLines(backgroundNames);
        return;
      }
      const next = args.join(' ').trim();
      if (!backgroundNames.includes(next)) {
        addLine(`bg not found: ${next}`, 'muted');
        return;
      }
      document.documentElement.dataset.bg = next;
      storageSet(BG_KEY, next);
      addLine(`bg set: ${next}`);
    },
    theme: (args) => {
      if (!args.length) {
        addLine(
          `current theme: ${document.documentElement.dataset.themeSetting || THEME_SYSTEM}`,
        );
        return;
      }
      const next = args.join(' ').trim();
      if (!themeNames.includes(next)) {
        addLine(`theme not found: ${next}`, 'muted');
        return;
      }
      setTheme(next);
      addLine(`theme set: ${next}`);
    },
    animation: (args) => {
      const requestedWidth = parseAnimationDimension(args[0]);
      const requestedHeight = parseAnimationDimension(args[1]);
      if (
        Number.isNaN(requestedWidth) ||
        Number.isNaN(requestedHeight) ||
        args.length > 2
      ) {
        addLine('usage: animation [width] [height]', 'muted');
        addLine('example: animation 900 180', 'muted');
        return;
      }
      addLine('animation', 'muted');
      return startTrippyAnimation(requestedWidth, requestedHeight);
    },
    clear: () => {
      stopConsoleAnimation();
      lines.replaceChildren();
    },
    exit: () => {
      stopConsoleAnimation();
      location.href = '/';
    },
  };
  const commandNames = Object.keys(commands).sort((a, b) => a.localeCompare(b));

  const runCommand = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    addLineParts([
      { text: `${prompt} `, className: 'console-prompt-text' },
      { text: trimmed, className: 'console-muted' },
    ]);
    const { command, args } = parseCommand(trimmed);
    const handler = Object.hasOwn(commands, command)
      ? commands[command]
      : undefined;
    if (!handler) {
      addLine(`unknown command: ${command}`, 'muted');
      addLine('type "help" to list commands.', 'muted');
      return;
    }
    await handler(args);
  };

  const revealPrompt = () => {
    if (document.activeElement !== input) return;
    form.scrollIntoView({ block: 'nearest' });
    if (input.value) caret.scrollIntoView({ block: 'nearest' });
  };
  document
    .getElementById('bitmask-layer')!
    .addEventListener('close', revealPrompt);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value;
    if (value.trim()) consoleHistory.push(value);
    consoleHistoryIndex = consoleHistory.length;
    draft = '';
    input.value = '';
    scheduleCaretUpdate();
    void runCommand(value).then(() => {
      scrollToBottom();
      revealPrompt();
    });
  });

  ['input', 'keyup', 'click', 'focus'].forEach((eventName) => {
    input.addEventListener(eventName, scheduleCaretUpdate);
  });
  new ResizeObserver(() => {
    if (input.value) revealPrompt();
  }).observe(form);
  input.addEventListener('focus', () => setInputActive(true));
  input.addEventListener('blur', () => {
    setInputActive(false);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
      return;
    }
    if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'ArrowRight') {
      const value = input.value;
      const completion = getCompletion();
      const canApply =
        input.selectionStart === value.length &&
        completion &&
        completion !== value &&
        completion.startsWith(value);
      if (!canApply) return;
      e.preventDefault();
      input.value = completion;
      updateCaret();
      revealPrompt();
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = e.key === 'ArrowUp' ? -1 : 1;
      const next = consoleHistoryIndex + step;
      if (next < 0 || next > consoleHistory.length) return;
      if (consoleHistoryIndex === consoleHistory.length) draft = input.value;
      consoleHistoryIndex = next;
      input.value = consoleHistory[next] ?? draft;
      updateCaret();
      revealPrompt();
    }
  });

  output.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    input.blur();
  });

  output.addEventListener('click', () => {
    if (outputHasSelection()) return;
    input.focus();
  });

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      if (isInteractiveTarget(e.target)) return;
      input.focus({ preventScroll: true });
    },
    true,
  );

  updateTimestamp();
  setInterval(updateTimestamp, TIMESTAMP_REFRESH_MS);

  requestAnimationFrame(() => {
    input.focus({ preventScroll: true });
    setInputActive(true);
    scheduleCaretUpdate();
  });

  ASCII_ART.forEach((line) => addLine(line, 'art'));
  addLine(' ');
  addLine(
    'A yet minimal terminal for navigation, customization, and webtools.',
    'muted',
  );
  addLine(' ');
  void commands.help?.([]);
  scrollToBottom();
}
initConsole();
