export function footprint(grid, form) {
  const fields = form.elements;
  const across = Number(grid.dataset.columns);
  grid.style.setProperty('--across', across);
  const cells = Array.from({ length: across * Number(grid.dataset.rows) }, (_, index) => {
    const width = (index % across) + 1;
    const depth = Math.floor(index / across) + 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = width + ' × ' + depth;
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      fields.width.value = width;
      fields.depth.value = depth;
      form.dispatchEvent(new Event('input'));
    };
    grid.append(button);
    return { button, width, depth };
  });
  return () => {
    const w = fields.width.valueAsNumber,
      d = fields.depth.valueAsNumber;
    const fits = w <= across && d <= Number(grid.dataset.rows);
    for (const { button, width, depth } of cells) {
      button.classList.toggle('covered', fits && width <= w && depth <= d);
      button.setAttribute('aria-pressed', String(width === w && depth === d));
    }
  };
}
