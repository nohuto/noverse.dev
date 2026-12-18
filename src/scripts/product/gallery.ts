export {};

const gallery = document.querySelector<HTMLElement>('#product-slides');
const status = document.querySelector('#product-gallery-status');

if (gallery) {
  const count = gallery.children.length;
  let width = gallery.clientWidth || 1;
  let current = Math.round(gallery.scrollLeft / width);
  const setCurrent = (index: number) => {
    if (index === current) return;
    current = index;
    if (status) status.textContent = `Screenshot ${index + 1} of ${count}`;
  };
  const show = (index: number) => {
    setCurrent(index);
    gallery.scrollTo({ left: index * width, behavior: 'instant' });
  };
  const move = (direction: number) => {
    const index = (current + direction + count) % count;
    show(index);
    return index;
  };

  document
    .querySelectorAll<HTMLButtonElement>('[data-gallery-direction]')
    .forEach((button) => {
      button.hidden = false;
      button.addEventListener('click', () =>
        move(Number(button.dataset.galleryDirection)),
      );
    });

  gallery.parentElement?.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = move(event.key === 'ArrowLeft' ? -1 : 1);
    const slide = gallery.children[index];
    if (
      event.target instanceof Node &&
      gallery.contains(event.target) &&
      slide instanceof HTMLElement
    )
      slide.focus();
  });

  gallery.addEventListener('focusin', (event) => {
    const index = [...gallery.children].findIndex(
      (slide) => event.target instanceof Node && slide.contains(event.target),
    );
    if (index >= 0 && index !== current) show(index);
  });

  const sync = () => {
    const nextWidth = gallery.clientWidth;
    if (!nextWidth) return;
    if (width === nextWidth)
      return setCurrent(Math.round(gallery.scrollLeft / width));
    width = nextWidth;
    show(current);
  };
  gallery.addEventListener('scroll', sync);
  new ResizeObserver(sync).observe(gallery);
}
