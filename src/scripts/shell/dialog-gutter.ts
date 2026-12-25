// Keeps the page in place when a dialog hides the scrollbar.
const root = document.documentElement;
document.addEventListener(
  'beforetoggle',
  ({ target }) => {
    if (
      target instanceof HTMLDialogElement &&
      !document.querySelector('dialog[open]')
    )
      root.toggleAttribute('data-scrollbar', innerWidth > root.clientWidth);
  },
  true,
);

export {};
