import { wildcardMatch } from './wildcard';
import '../../styles/select.css';

const DEFAULT_LIMIT = 300;
const pageHeader = document.querySelector<HTMLElement>('header.header');

type Item = { value: string; text: string; lower: string };

let openSelectUI: HTMLElement | null = null;
const closeSelectUIs = ({ restoreFocus = false } = {}) => {
  if (!openSelectUI) return;
  const trigger = openSelectUI.querySelector<HTMLElement>('.select-trigger');
  openSelectUI.classList.remove('open', 'open-up');
  openSelectUI
    .querySelector<HTMLElement>('.select-menu:popover-open')
    ?.hidePopover();
  openSelectUI
    .querySelector<HTMLElement>('.select-list')
    ?.style.removeProperty('max-height');
  trigger?.setAttribute('aria-expanded', 'false');
  openSelectUI = null;
  if (restoreFocus) trigger?.focus({ preventScroll: true });
};

const buildMatcher = (filterText: string) => {
  const checks = filterText
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => ({ term: term.toLowerCase(), wildcard: /[*?]/.test(term) }));
  if (!checks.length) return null;
  return (item: Item) =>
    checks.every(({ term, wildcard }) =>
      wildcard ? wildcardMatch(term, item.lower) : item.lower.includes(term),
    );
};

document
  .querySelectorAll<HTMLSelectElement>('select.select-enhanced')
  .forEach((select) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'select-ui';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'select-trigger';
    trigger.autofocus = select.autofocus;
    select.autofocus = false;
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const triggerLabel = document.createElement('span');
    triggerLabel.className = 'select-trigger-label';
    triggerLabel.id = `${select.id}-value`;
    trigger.append(triggerLabel);

    const menu = document.createElement('div');
    menu.className = 'select-menu';
    if (select.closest('dialog')) menu.popover = 'manual';
    const isSearchable = select.dataset.searchable === 'true';
    let searchValue = '';
    let limit = DEFAULT_LIMIT;
    let showAll = false;

    let searchInput: HTMLInputElement | null = null;
    let updateResultCount: ((shown: number, total: number) => void) | undefined;
    const list = document.createElement('div');
    list.className = 'select-list';
    list.id = `${select.id}-listbox`;
    list.setAttribute('role', 'listbox');
    trigger.setAttribute('aria-controls', list.id);

    const label = document.querySelector(`label[for="${select.id}"]`);
    if (label) {
      label.id ||= `${select.id}-label`;
      label.removeAttribute('for');
      trigger.setAttribute('aria-labelledby', `${label.id} ${triggerLabel.id}`);
      list.setAttribute('aria-labelledby', label.id);
    }

    if (isSearchable) {
      list.tabIndex = -1;
      searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.className = 'select-search';
      searchInput.placeholder = 'Filter...';
      searchInput.setAttribute('aria-label', 'Filter options');

      const menuMeta = document.createElement('div');
      menuMeta.className = 'select-menu-meta';

      const limitInput = document.createElement('input');
      limitInput.type = 'number';
      limitInput.inputMode = 'numeric';
      limitInput.min = '1';
      limitInput.step = '1';
      limitInput.setAttribute('aria-label', 'Result limit');

      const toggleAll = document.createElement('button');
      toggleAll.type = 'button';
      toggleAll.title = 'Show all';
      toggleAll.setAttribute('aria-label', 'Show all');

      let shownCount = 0;
      let limitDraft = '';
      let limitEdited = false;
      updateResultCount = (shown, total) => {
        shownCount = shown;
        if (document.activeElement !== limitInput)
          limitInput.value = String(shown);
        limitInput.max = String(Math.max(1, total));
        menuMeta.style.setProperty(
          '--result-limit-digits',
          String(limitInput.max.length),
        );
        toggleAll.textContent = String(total);
        toggleAll.setAttribute('aria-pressed', String(showAll));
      };

      limitInput.addEventListener('focus', () => {
        limitDraft = String(Math.min(limit, Number(limitInput.max)));
        limitInput.value = limitDraft;
        limitInput.select();
      });
      limitInput.addEventListener('beforeinput', (event) => {
        const text = event.data ?? event.dataTransfer?.getData('text/plain');
        if (text && /\D/.test(text)) event.preventDefault();
      });
      limitInput.addEventListener('input', () => {
        const { max, value, valueAsNumber } = limitInput;
        if (limitInput.validity.badInput || /\D/.test(value)) {
          limitInput.value = limitDraft;
          return;
        }
        if (valueAsNumber > Number(max)) limitInput.value = max;
        else if (value.length > max.length)
          limitInput.value = String(valueAsNumber);
        limitDraft = limitInput.value;
        limitEdited = true;
      });
      limitInput.addEventListener('blur', () => {
        const value = limitInput.valueAsNumber;
        if (
          limitEdited &&
          Number.isSafeInteger(value) &&
          limitInput.validity.valid &&
          (value !== limit || showAll)
        ) {
          limit = value;
          showAll = false;
          refresh();
        }
        limitEdited = false;
        limitInput.value = String(shownCount);
      });
      limitInput.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') limitEdited = false;
        searchInput?.focus({ preventScroll: true });
      });
      toggleAll.addEventListener('click', () => {
        showAll = !showAll;
        refresh();
      });
      menuMeta.append(limitInput, ' / ', toggleAll);
      menu.append(searchInput, list, menuMeta);
    } else {
      menu.append(list);
    }

    let optionsDirty = true;
    let items: Item[] = [];
    let typed = '';
    let typedAt = 0;
    const toItem = (value: string, text = value) => ({
      value,
      text,
      lower: text.toLowerCase(),
    });
    const readItems = () => {
      items = Array.from(select.options, (option) =>
        toItem(option.value, option.textContent || ''),
      );
    };
    readItems();

    const buildOptions = () => {
      const matcher = buildMatcher(searchValue);
      const filtered = matcher ? items.filter(matcher) : items;
      if (matcher) {
        const term = searchValue.trim().toLowerCase();
        const exact = filtered.findIndex(
          ({ lower }) =>
            lower === term || lower.replace(/\.[^.]*$/, '') === term,
        );
        if (exact > 0) filtered.unshift(...filtered.splice(exact, 1));
      }
      const shown =
        isSearchable && !showAll ? filtered.slice(0, limit) : filtered;
      list.replaceChildren(
        ...shown.map((item) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'select-option';
          if (isSearchable) button.tabIndex = -1;
          const text = document.createElement('span');
          text.className = 'select-option-label';
          text.textContent = item.text;
          button.append(text);
          button.dataset.value = item.value;
          button.setAttribute('role', 'option');
          return button;
        }),
      );
      updateResultCount?.(shown.length, filtered.length);
      optionsDirty = false;
    };

    const updateActive = () => {
      const selected = select.options[select.selectedIndex];
      triggerLabel.textContent = selected ? selected.textContent : select.value;
      list
        .querySelectorAll<HTMLButtonElement>('.select-option')
        .forEach((button) => {
          const active = button.dataset.value === select.value;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-selected', String(active));
        });
    };

    const refresh = () => {
      buildOptions();
      updateActive();
    };

    const syncMenuOptions = () => {
      if (wrapper.classList.contains('open') && optionsDirty) buildOptions();
      updateActive();
    };

    const positionMenu = () => {
      wrapper.classList.remove('open-up');
      list.style.removeProperty('max-height');
      const triggerRect = trigger.getBoundingClientRect();
      if (menu.popover) {
        menu.style.left = `${triggerRect.left}px`;
        menu.style.width = `${triggerRect.width}px`;
      }
      const below = Math.max(0, innerHeight - triggerRect.bottom - 12);
      const top = menu.popover ? 0 : (pageHeader?.offsetHeight ?? 0);
      const above = Math.max(0, triggerRect.top - top - 12);
      const menuHeight = menu.offsetHeight;
      const openUp = below < menuHeight && above > below;
      const chromeHeight = menuHeight - list.offsetHeight;
      list.style.maxHeight = `${Math.min(240, Math.max(0, (openUp ? above : below) - chromeHeight))}px`;
      if (menu.popover)
        menu.style.top = `${openUp ? triggerRect.top - menu.offsetHeight - 4 : triggerRect.bottom + 4}px`;
      else wrapper.classList.toggle('open-up', openUp);

      const menuRect = menu.getBoundingClientRect();
      const overflow = openUp
        ? top + 8 - menuRect.top
        : menuRect.bottom - (innerHeight - 8);
      if (overflow > 0)
        list.style.maxHeight = `${Math.max(0, list.offsetHeight - Math.ceil(overflow))}px`;
    };

    const showOption = (option: HTMLButtonElement | undefined) => {
      if (!option) return;
      option.focus({ preventScroll: true });
      const optionRect = option.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      if (optionRect.top < listRect.top)
        list.scrollTop -= listRect.top - optionRect.top;
      else if (optionRect.bottom > listRect.bottom)
        list.scrollTop += optionRect.bottom - listRect.bottom;
    };

    const focusListOption = (target: string) => {
      const options = Array.from(
        list.querySelectorAll<HTMLButtonElement>('.select-option'),
      );
      const activeIndex = options.findIndex((option) =>
        option.classList.contains('is-active'),
      );
      const index =
        target === 'last'
          ? options.length - 1
          : target === 'active' && activeIndex >= 0
            ? activeIndex
            : 0;
      showOption(options[index]);
    };

    const toggleOpen = (focusTarget = 'active') => {
      const opening = !wrapper.classList.contains('open');
      closeSelectUIs();
      if (!opening) return;
      typed = '';
      openSelectUI = wrapper;
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      syncMenuOptions();
      if (menu.popover) menu.showPopover();
      positionMenu();
      requestAnimationFrame(() =>
        searchInput
          ? searchInput.focus({ preventScroll: true })
          : focusListOption(focusTarget),
      );
    };

    updateActive();
    select.addEventListener('change', syncMenuOptions);
    select.addEventListener('value-updated', syncMenuOptions);
    select.addEventListener('options-updated', (event) => {
      const detail = (event as CustomEvent).detail;
      const focused = list.querySelector<HTMLElement>(':focus')?.dataset.value;
      if (searchInput && openSelectUI !== wrapper)
        searchValue = searchInput.value = '';
      if (Array.isArray(detail?.options))
        items = detail.options.map((value: string) => toItem(value));
      else readItems();
      optionsDirty = true;
      syncMenuOptions();
      if (focused !== undefined) {
        const option = list.querySelector<HTMLButtonElement>(
          `[data-value="${CSS.escape(focused)}"]`,
        );
        if (option) showOption(option);
        else (searchInput ?? trigger).focus({ preventScroll: true });
      }
    });
    if (menu.popover || isSearchable)
      list.addEventListener('mousedown', (event) => event.preventDefault());
    list.addEventListener('click', (event) => {
      const option = (event.target as Element).closest<HTMLButtonElement>(
        '.select-option',
      );
      if (!option) return;
      const value = option.dataset.value || '';
      if (!select.querySelector(`option[value="${CSS.escape(value)}"]`))
        select.replaceChildren(new Option(value, value));
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      closeSelectUIs();
      trigger.focus({ preventScroll: true });
    });
    let touched = false;
    trigger.addEventListener('pointerdown', (event) => {
      touched = event.pointerType === 'touch';
      if (event.button !== 0 || touched) return;
      event.preventDefault();
      event.stopPropagation();
      toggleOpen();
    });
    trigger.addEventListener('click', (event) => {
      if (event.detail === 0 || touched) toggleOpen();
    });
    trigger.addEventListener('keydown', (event) => {
      if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      if (!wrapper.classList.contains('open'))
        toggleOpen(event.key === 'ArrowUp' ? 'last' : 'active');
    });
    list.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        if (!isSearchable) closeSelectUIs({ restoreFocus: true });
        return;
      }
      const options = Array.from(
        list.querySelectorAll<HTMLButtonElement>('.select-option'),
      );
      const current = (event.target as Element).closest<HTMLButtonElement>(
        '.select-option',
      );
      const index = current ? options.indexOf(current) : -1;
      let nextIndex = -1;
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
        typed = '';
      if (event.key === 'ArrowDown')
        nextIndex = index < 0 ? 0 : (index + 1) % options.length;
      else if (event.key === 'ArrowUp')
        nextIndex =
          index < 0
            ? options.length - 1
            : (index - 1 + options.length) % options.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = options.length - 1;
      else if (
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const fresh = !typed || event.timeStamp - typedAt > 500;
        if (event.key === ' ' && fresh) return;
        const key = event.key.toLowerCase();
        typed = fresh ? key : typed + key;
        typedAt = event.timeStamp;
        event.preventDefault();
        const repeat = [...typed].every((char) => char === key);
        const term = repeat ? key : typed;
        const start = repeat ? index + 1 : Math.max(index, 0);
        for (let i = 0; i < options.length; i++) {
          const at = (start + i) % options.length;
          if (options[at]?.textContent?.trim().toLowerCase().startsWith(term)) {
            nextIndex = at;
            break;
          }
        }
      }
      if (nextIndex < 0 || !options.length) return;
      event.preventDefault();
      showOption(options[nextIndex]);
    });
    searchInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing && searchValue.trim()) {
        event.preventDefault();
        list.querySelector<HTMLButtonElement>('.select-option')?.click();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      focusListOption(event.key === 'ArrowUp' ? 'last' : 'first');
    });
    searchInput?.addEventListener('input', () => {
      searchValue = searchInput!.value;
      refresh();
    });

    select.before(wrapper);
    wrapper.append(trigger, menu, select);
    select.classList.add('select-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
  });

for (const type of ['pointerdown', 'focusin'])
  document.addEventListener(type, (event) => {
    if (openSelectUI && !openSelectUI.contains(event.target as Node))
      closeSelectUIs();
  });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !openSelectUI) return;
  event.preventDefault();
  closeSelectUIs({ restoreFocus: true });
});
document
  .querySelectorAll<HTMLDialogElement>('dialog:has(select.select-enhanced)')
  .forEach((dialog) => {
    dialog.addEventListener('close', () => closeSelectUIs());
    dialog.addEventListener(
      'scroll',
      (event) => {
        if (
          event.target instanceof Element &&
          !event.target.closest('.select-menu')
        )
          closeSelectUIs();
      },
      { capture: true, passive: true },
    );
  });
window.addEventListener('resize', () => closeSelectUIs());
window.addEventListener('scroll', () => closeSelectUIs(), { passive: true });
