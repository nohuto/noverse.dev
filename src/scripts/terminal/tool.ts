export const initFloatingTool = (
  name: string,
  load: (layer: HTMLDialogElement) => Promise<() => void>,
  onError: () => void,
) => {
  const layer = document.getElementById(`${name}-layer`) as HTMLDialogElement;
  const targetHash = `#${name}`;
  const isHashActive = () => location.hash.toLowerCase() === targetHash;
  const syncHash = (active: boolean) => {
    if (active === isHashActive()) return;
    history.replaceState(
      history.state,
      '',
      `${location.pathname}${location.search}${active ? targetHash : ''}`,
    );
  };
  let ready: Promise<() => void> | undefined;
  const open = async (fromHash: boolean) => {
    try {
      ready ??= load(layer);
      const show = await ready;
      if (fromHash && !isHashActive()) return;
      syncHash(true);
      if (!layer.open) show();
    } catch (error) {
      console.error(error);
      ready = undefined;
      onError();
    }
  };
  const syncDialog = () => {
    if (isHashActive()) void open(true);
    else if (layer.open) layer.close();
  };
  layer.addEventListener('close', () => syncHash(false));
  window.addEventListener('hashchange', syncDialog);
  syncDialog();
  return () => open(false);
};
