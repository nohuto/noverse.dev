export const createNode = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string | null = null,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
};

export const closeOnFocusLeave = (
  container: HTMLElement | null,
  close: () => void,
) =>
  container?.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && !container.contains(next)) close();
  });
