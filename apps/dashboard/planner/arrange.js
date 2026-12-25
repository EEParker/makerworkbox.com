// Try several deterministic orders without rotating bins or changing individual settings.
// This is a first-fit search. "Compact" describes a candidate, not an optimality claim.
function fit(entries, cols, rows) {
  const used = new Uint16Array(rows);
  const result = new Array(entries.length);
  for (const { index, bin } of entries) {
    const { w, d } = bin,
      mask = (1 << w) - 1;
    search: for (let y = 0; y <= rows - d; y++) {
      let blocked = 0;
      for (let j = y; j < y + d; j++) blocked |= used[j];
      for (let x = 0; x <= cols - w; x++) {
        if (blocked & (mask << x)) continue;
        for (let j = y; j < y + d; j++) used[j] |= mask << x;
        result[index] = { ...bin, x, y };
        break search;
      }
    }
    if (!result[index]) return null;
  }
  return result;
}
export function proposals(bins) {
  if (!bins.length) return [];
  const count = bins.reduce((n, b) => n + b.w * b.d, 0);
  if (count > 144) return [];
  const orders = [(b) => b.d * 10 + b.w, (b) => b.w * 10 + b.d, (b) => b.w * b.d].map((score) =>
    bins.map((bin, index) => ({ bin, index })).sort((a, b) => score(b.bin) - score(a.bin)),
  );
  const options = [];
  function add(title, cols, rows, placed) {
    if (cols > 12 || rows > 12 || options.some((o) => o.cols === cols && o.rows === rows)) return;
    options.push({ title, cols, rows, bins: placed, empty: cols * rows - count });
  }
  const left = Math.min(...bins.map((b) => b.x)),
    back = Math.min(...bins.map((b) => b.y));
  add(
    'Keep arrangement',
    Math.max(...bins.map((b) => b.x + b.w)) - left,
    Math.max(...bins.map((b) => b.y + b.d)) - back,
    bins.map((b) => ({ ...b, x: b.x - left, y: b.y - back })),
  );
  const sizes = [];
  for (let w = Math.max(...bins.map((b) => b.w)); w <= 12; w++)
    for (let d = Math.max(...bins.map((b) => b.d)); d <= 12; d++) if (w * d >= count) sizes.push([w, d]);
  sizes.sort(([w, d], [u, v]) => w * d - u * v || Math.abs(w - d) - Math.abs(u - v) || u - w);
  for (const [w, d] of sizes) {
    for (const order of orders) {
      const placed = fit(order, w, d);
      if (!placed) continue;
      const width = Math.max(...placed.map((b) => b.x + b.w)),
        depth = Math.max(...placed.map((b) => b.y + b.d));
      if (width === w && depth === d) add('Compact', width, depth, placed);
      break;
    }
    if (options.length >= 4) break;
  }
  return options;
}

export function arrangeDialog(body, plan, apply) {
  const choices = proposals(plan.bins);
  if (!choices.length)
    throw Error('No arrangement found up to 12 × 12. Move bins closer or remove some bins.');
  const dialog = document.createElement('dialog');
  dialog.className = 'planner-dialog arrange-dialog';
  dialog.setAttribute('aria-labelledby', 'arrange-title');
  dialog.innerHTML = `<div class="dialog-title"><h2 id="arrange-title">Fit grid to bins</h2><button aria-label="Close suggestions">×</button></div>
    <p>Choose a smaller grid or rearrange your bins. Each bin keeps its size, orientation and settings. Undo restores the previous layout.</p>
    <div class="suggestions"></div>
    <small>These dimensions cover the grid only. The case walls, latches and hinges need extra space on the print bed.</small>`;
  for (const choice of choices) {
    const { cols, rows, title, empty } = choice;
    const button = document.createElement('button');
    button.innerHTML =
      '<strong>' +
      title +
      ' · ' +
      cols +
      ' × ' +
      rows +
      '</strong><div></div><small>' +
      cols * 42 +
      ' × ' +
      rows * 42 +
      ' mm · ' +
      empty +
      ' free</small>';
    const grid = button.querySelector('div');
    grid.style.gridTemplate = 'repeat(' + rows + ',1fr) / repeat(' + cols + ',1fr)';
    grid.style.aspectRatio = cols + '/' + rows;
    grid.style.width = 'min(100%,' + (120 * cols) / rows + 'px)';
    for (const b of choice.bins) {
      const tile = document.createElement('span');
      tile.style.gridArea = [b.y + 1, b.x + 1, 'span ' + b.d, 'span ' + b.w].join('/');
      tile.className = b.tool ? 'tool' : '';
      tile.title = b.text || b.w + ' × ' + b.d;
      grid.append(tile);
    }
    button.onclick = () => {
      dialog.close();
      apply({ ...plan, width: cols * 42, depth: rows * 42, bins: choice.bins });
    };
    dialog.querySelector('.suggestions').append(button);
  }
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  body.append(dialog);
  dialog.showModal();
}
