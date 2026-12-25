export function startTerminalAnimation(
  {
    output,
    form,
    isFloating,
    addNodeLine,
    scrollToBottom,
  }: {
    output: HTMLElement;
    form: HTMLFormElement;
    isFloating(): boolean;
    addNodeLine(node: Node, className: string): HTMLElement;
    scrollToBottom(): void;
  },
  requestedWidth: number | null,
  requestedHeight: number | null,
) {
  const container = document.createElement('div');
  container.className = 'console-animation';

  const gridContainer = document.createElement('div');
  gridContainer.className = 'trippy-grid-container';

  const canvas = document.createElement('canvas');
  canvas.className = 'trippy-grid';
  canvas.setAttribute('aria-label', 'Terminal animation');

  gridContainer.appendChild(canvas);
  container.appendChild(gridContainer);

  const line = addNodeLine(container, 'console-animation-line');
  const ctx = canvas.getContext('2d')!;

  const charRangeStart = 33;
  const charRangeEnd = 126;
  const charRangeMax = charRangeEnd - charRangeStart;
  const targetFrameMs = 1000 / 30;
  let cellWidth = 10;
  let cellHeight = 10;
  let colCount = 0;
  let rowCount = 0;
  let canvasWidth = 0;
  let canvasHeight = 0;
  let xTerms = new Float32Array(0);
  let yTerms = new Float32Array(0);

  const glyphAtlas = document.createElement('canvas');
  const glyphPadding = 2;
  let glyphWidth = 0;
  let glyphHeight = 0;
  let glyphAtlasKey = '';
  let palette: string[] = [];
  let rafId = 0;
  let lastFrame = 0;
  let visible = true;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const getThemePalette = () => {
    const rootStyle = getComputedStyle(document.documentElement);
    return [
      '--accent',
      '--accent-2',
      '--text',
      '--muted',
      '--success',
      '--warning',
    ].map((name) => rootStyle.getPropertyValue(name).trim());
  };

  const applyRequestedSize = () => {
    const outputHeight = isFloating()
      ? output.clientHeight
      : window.innerHeight;
    const maxWidth = Math.max(1, line.clientWidth);
    const maxHeight = Math.max(80, outputHeight - form.offsetHeight - 12);
    const nextWidth = requestedWidth
      ? Math.min(requestedWidth, maxWidth)
      : maxWidth;
    const nextHeight = requestedHeight
      ? Math.min(requestedHeight, maxHeight)
      : Math.min(Math.max(145, outputHeight * 0.26), 230, maxHeight);
    gridContainer.style.width = `${Math.floor(nextWidth)}px`;
    gridContainer.style.height = `${Math.floor(nextHeight)}px`;
  };

  const buildGlyphAtlas = (font: string) => {
    const key = `${font}|${cellWidth}|${cellHeight}|${palette.join()}`;
    if (key === glyphAtlasKey) return;
    glyphAtlasKey = key;
    glyphWidth = Math.ceil(cellWidth);
    glyphHeight = Math.ceil(cellHeight);
    const pitchX = glyphWidth + glyphPadding;
    const pitchY = glyphHeight + glyphPadding;
    glyphAtlas.width = pitchX * charRangeMax;
    glyphAtlas.height = pitchY * palette.length;
    const atlasCtx = glyphAtlas.getContext('2d')!;
    atlasCtx.font = font;
    atlasCtx.textBaseline = 'top';
    palette.forEach((color, row) => {
      atlasCtx.fillStyle = color;
      for (let code = 0; code < charRangeMax; code += 1) {
        atlasCtx.fillText(
          String.fromCharCode(charRangeStart + code),
          code * pitchX,
          row * pitchY,
        );
      }
    });
  };

  const updateSize = () => {
    applyRequestedSize();

    const rect = gridContainer.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.floor(rect.width));
    const nextHeight = Math.max(1, Math.floor(rect.height));
    const gridStyle = getComputedStyle(canvas);
    const fontSize = parseFloat(gridStyle.fontSize) || 10;
    const lineHeight = parseFloat(gridStyle.lineHeight) || fontSize;
    const font = `${fontSize}px ${gridStyle.fontFamily}`;

    ctx.font = font;
    ctx.textBaseline = 'top';
    cellWidth = Math.max(1, ctx.measureText('M').width);
    cellHeight = Math.max(1, lineHeight);
    colCount = Math.max(1, Math.floor(nextWidth / cellWidth));
    rowCount = Math.max(1, Math.floor(nextHeight / cellHeight));
    canvasWidth = Math.ceil(colCount * cellWidth);
    canvasHeight = Math.ceil(rowCount * cellHeight);

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${canvasHeight}px`;

    ctx.imageSmoothingEnabled = false;
    palette = getThemePalette();
    buildGlyphAtlas(font);

    xTerms = new Float32Array(colCount);
    yTerms = new Float32Array(rowCount);
    const cx = Math.floor(colCount / 2);
    const cy = Math.floor(rowCount / 2);
    for (let x = 0; x < colCount; x += 1) xTerms[x] = Math.cos((x - cx) / 8.0);
    for (let y = 0; y < rowCount; y += 1) yTerms[y] = Math.sin((y - cy) / 8.0);

    scrollToBottom();
    resume();
  };

  const draw = (ticks: number) => {
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    const t = 100 + ticks * 0.001;

    for (let y = 0; y < rowCount; y += 1) {
      const yTerm = yTerms[y] ?? 0;
      const drawY = y * cellHeight;
      for (let x = 0; x < colCount; x += 1) {
        const v = ((xTerms[x] ?? 0) + yTerm + t) * 16;
        const charVal = Math.floor(v % charRangeMax);
        const glyphIndex = (charVal + charRangeMax) % charRangeMax;
        const colorIndex = glyphIndex % palette.length;
        ctx.drawImage(
          glyphAtlas,
          glyphIndex * (glyphWidth + glyphPadding),
          colorIndex * (glyphHeight + glyphPadding),
          glyphWidth,
          glyphHeight,
          x * cellWidth,
          drawY,
          glyphWidth,
          glyphHeight,
        );
      }
    }
  };

  const render = (ticks: number) => {
    rafId = 0;
    if (!line.isConnected || !visible || reducedMotion.matches) return;
    rafId = requestAnimationFrame(render);
    if (ticks - lastFrame < targetFrameMs) return;
    lastFrame = ticks;
    draw(ticks);
  };

  function resume() {
    if (reducedMotion.matches) draw(lastFrame);
    else if (visible && !rafId) rafId = requestAnimationFrame(render);
  }

  const visibilityObserver = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? true;
    resume();
  });
  const resizeObserver = new ResizeObserver(updateSize);
  visibilityObserver.observe(line);
  resizeObserver.observe(line);
  resizeObserver.observe(output);
  document.addEventListener('theme-change', updateSize);
  reducedMotion.addEventListener('change', resume);
  applyRequestedSize();

  return () => {
    cancelAnimationFrame(rafId);
    visibilityObserver.disconnect();
    resizeObserver.disconnect();
    document.removeEventListener('theme-change', updateSize);
    reducedMotion.removeEventListener('change', resume);
    line.remove();
  };
}
