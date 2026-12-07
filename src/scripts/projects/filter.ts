export {};

const SEARCH_QUERY_PARAM = 'q';

const searchInput = document.querySelector<HTMLInputElement>('#project-search');
const cards = [...document.querySelectorAll<HTMLElement>('.project-card')];
const containers = [
  ...document.querySelectorAll<HTMLElement>('.project-group, .project-grid'),
];
const emptyState = document.querySelector<HTMLElement>('#project-empty');
const archive = document.querySelector<HTMLDetailsElement>(
  '[data-project-archive]',
);
let archiveWasOpen: boolean | undefined;

if (searchInput && cards.length) initProjectFilter(searchInput);

function initProjectFilter(input: HTMLInputElement) {
  const cardData = cards.map((card) => ({
    card,
    fields: [
      card.querySelector('.project-title')?.textContent,
      card.dataset.repo,
      card.querySelector('.project-desc')?.textContent,
    ].map((field) => (field || '').toLowerCase()),
  }));

  const applyFilter = () => {
    const search = input.value.trim().toLowerCase();
    let visible = 0;
    for (const { card, fields } of cardData) {
      card.hidden = !!search && !fields.some((field) => field.includes(search));
      if (card.hidden) card.querySelector('video')?.pause();
      if (!card.hidden) visible++;
    }
    for (const container of containers) {
      container.hidden = !container.querySelector(
        '.project-card:not([hidden])',
      );
    }
    if (archive) {
      const matches = archive.querySelectorAll(
        '.project-card:not([hidden])',
      ).length;
      if (search) {
        archiveWasOpen ??= archive.open;
        archive.open = matches > 0;
      } else if (archiveWasOpen !== undefined) {
        archive.open = archiveWasOpen;
        archiveWasOpen = undefined;
      }
    }
    if (emptyState) emptyState.hidden = visible > 0;
  };

  const updateUrl = () => {
    const url = new URL(location.href);
    const search = input.value.trim();
    if (search) url.searchParams.set(SEARCH_QUERY_PARAM, search);
    else url.searchParams.delete(SEARCH_QUERY_PARAM);
    history.replaceState(history.state, '', url);
  };

  input.value =
    new URLSearchParams(location.search).get(SEARCH_QUERY_PARAM) ?? '';
  if (archive) {
    archive.addEventListener('toggle', () => {
      if (!archive.open)
        archive.querySelectorAll('video').forEach((video) => video.pause());
    });
  }
  input.addEventListener('input', () => {
    applyFilter();
    updateUrl();
  });
  applyFilter();
}
