import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MIN_WIDTH,
  sidebarMaxWidth,
  sidebarWidth,
} from '../utils/sidebar-width';
import { withZenMode } from '../utils/zen-mode';
import { storageGet, storageSet } from './shell/storage';

const root = document.documentElement;
const pane = document.getElementById('starlight__sidebar');
const resizer = document.querySelector<HTMLElement>('.sidebar-resizer');
const toggles = document.querySelectorAll<HTMLButtonElement>(
  '[data-sidebar-toggle]',
);
const savedWidth = () => {
  const saved = Number(storageGet('sidebar-width'));
  return Number.isFinite(saved) && saved > 0 ? saved : SIDEBAR_DEFAULT_WIDTH;
};
let width = savedWidth();
let collapsed = root.hasAttribute('data-sidebar-collapsed');

const updateSidebar = () => {
  const currentWidth = sidebarWidth(width, innerWidth);
  root.style.setProperty('--sidebar-saved-width', `${currentWidth}px`);
  root.toggleAttribute('data-sidebar-collapsed', collapsed);
  toggles.forEach((button) => {
    button.setAttribute('aria-expanded', String(!collapsed));
    button.setAttribute(
      'aria-label',
      `${collapsed ? 'Expand' : 'Collapse'} sidebar`,
    );
  });
  resizer?.setAttribute('aria-valuenow', String(currentWidth));
  resizer?.setAttribute('aria-valuemax', String(sidebarMaxWidth(innerWidth)));
};
const setCollapsed = (value: boolean) => {
  collapsed = value;
  updateSidebar();
  storageSet('sidebar-collapsed', String(value));
};
const saveWidth = () => storageSet('sidebar-width', String(width));
const setWidth = (value: number) => {
  width = sidebarWidth(value, innerWidth);
  updateSidebar();
};
updateSidebar();
window.addEventListener('resize', updateSidebar);
matchMedia('(min-width: 50em)').addEventListener('change', ({ matches }) => {
  if (matches)
    document
      .querySelectorAll('.main-frame[inert], .sl-skip-link[inert]')
      .forEach((element) => element.removeAttribute('inert'));
});
const mobileToc = document.querySelector<HTMLDetailsElement>(
  '#starlight__mobile-toc',
);
mobileToc?.addEventListener('focusout', ({ relatedTarget }) => {
  if (relatedTarget instanceof Node && !mobileToc.contains(relatedTarget))
    mobileToc.open = false;
});
toggles.forEach((button) =>
  button.addEventListener('click', () => setCollapsed(!collapsed)),
);
document.addEventListener('sidebar-expand', () => setCollapsed(false));
resizer?.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  resizer.setPointerCapture(event.pointerId);
  root.toggleAttribute('data-sidebar-resizing', true);
  event.preventDefault();
});
resizer?.addEventListener('pointermove', (event) => {
  if (resizer.hasPointerCapture(event.pointerId)) setWidth(event.clientX);
});
resizer?.addEventListener('lostpointercapture', () => {
  root.removeAttribute('data-sidebar-resizing');
  saveWidth();
});
resizer?.addEventListener('dblclick', () => {
  setWidth(SIDEBAR_DEFAULT_WIDTH);
  saveWidth();
});
resizer?.addEventListener('keydown', (event) => {
  if (event.altKey || event.metaKey) return;
  const currentWidth = sidebarWidth(width, innerWidth);
  const widths: Record<string, number> = {
    ArrowLeft: currentWidth - 10,
    ArrowRight: currentWidth + 10,
    Home: SIDEBAR_MIN_WIDTH,
    End: sidebarMaxWidth(innerWidth),
  };
  const nextWidth = widths[event.key];
  if (nextWidth === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  setWidth(nextWidth);
  saveWidth();
});

const preserveLinkMode = (link: HTMLAnchorElement) => {
  if (link.download || (link.target && link.target !== '_self')) return;
  const original = link.getAttribute('href');
  if (!original) return;
  const href = withZenMode(original, new URL(location.href));
  if (href !== original) link.setAttribute('href', href);
};
const updateZen = () => {
  const active = new URL(location.href).searchParams.get('view') === 'zen';
  root.toggleAttribute('data-zen', active);
  document
    .querySelectorAll<HTMLButtonElement>('[data-zen-toggle]')
    .forEach((button) => {
      button.setAttribute(
        'aria-label',
        `${active ? 'Exit' : 'Enter'} Zen mode`,
      );
    });
};
const toggleZen = () => {
  if (pane?.matches(':popover-open')) pane.hidePopover();
  const url = new URL(location.href);
  if (url.searchParams.get('view') === 'zen') url.searchParams.delete('view');
  else url.searchParams.set('view', 'zen');
  history.replaceState(history.state, '', url);
  updateZen();
  document
    .querySelector<HTMLButtonElement>(
      root.hasAttribute('data-zen') ? '.zen-exit' : '[data-zen-toggle]',
    )
    ?.focus();
};
const scrollTop = document.querySelector<HTMLButtonElement>(
  '.scroll-to-top-button',
)!;
const updateScrollTop = () =>
  scrollTop.classList.toggle('visible', scrollY > 300);
updateScrollTop();
window.addEventListener('scroll', updateScrollTop, { passive: true });
scrollTop.addEventListener('click', () => window.scrollTo({ top: 0 }));

updateZen();
window.addEventListener('popstate', updateZen);
window.addEventListener('pageshow', ({ persisted }) => {
  updateZen();
  if (!persisted || storageGet('sidebar-collapsed') === undefined) return;
  width = savedWidth();
  collapsed = storageGet('sidebar-collapsed') === 'true';
  updateSidebar();
});
document
  .querySelectorAll('[data-zen-toggle]')
  .forEach((button) => button.addEventListener('click', toggleZen));
for (const type of ['click', 'auxclick', 'contextmenu'])
  document.addEventListener(
    type,
    (event) => {
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('a[href]')
          : null;
      if (link) preserveLinkMode(link);
    },
    { capture: true },
  );
