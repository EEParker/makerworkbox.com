// Use a temporary occupancy grid so a batch either fits in full or changes nothing.
export function additions(plan, regions, width, depth, captions, copies, fill) {
  const max = plan.profile === 'gf' ? 7 : 10;
  if (![width, depth].every((v) => Number.isInteger(v) && v >= 1 && v <= max))
    throw Error('Use whole sizes from 1 to ' + max + ' cells.');
  const names = captions
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.some((n) => n.length > 60)) throw Error('Keep each name to 60 characters or fewer.');
  if (!names.length) names.push('');
  if (!fill && (!Number.isInteger(copies) || copies < 1 || names.length * copies > 576))
    throw Error('Use a whole copy count and up to 576 bins.');
  const wanted = fill ? 576 : names.length * copies;
  const added = [];
  for (const g of regions) {
    const grid = Array.from({ length: g.depth }, () => new Uint8Array(g.width));
    function mark(x, y, w, d) {
      for (let j = y; j < y + d; j++) grid[j].fill(1, x, x + w);
    }
    for (const bin of plan.bins)
      if (bin.section === g.section) {
        mark(bin.x, bin.y, bin.section ? bin.d : bin.w, bin.section ? bin.w : bin.d);
      }
    const w = g.section ? depth : width,
      d = g.section ? width : depth;
    for (let y = 0; y <= g.depth - d; y++)
      for (let x = 0; x <= g.width - w; x++) {
        let free = true;
        for (let j = y; j < y + d && free; j++) free = !grid[j].subarray(x, x + w).includes(1);
        if (!free) continue;
        const text = fill ? '' : names[Math.floor(added.length / copies)];
        added.push({ x, y, w: width, d: depth, section: g.section, text });
        mark(x, y, w, d);
        if (added.length === wanted) return added;
      }
  }
  if (!added.length) throw Error('No space for this size. Try smaller bins or move an existing bin.');
  if (!fill)
    throw Error(
      'Only ' + added.length + ' of ' + wanted + ' bins fit. Reduce the count or choose a smaller size.',
    );
  return added;
}

export function partsDialog(body, plan, grids, apply) {
  const dialog = document.createElement('dialog');
  dialog.className = 'planner-dialog parts-dialog';
  dialog.setAttribute('aria-labelledby', 'parts-title');
  dialog.innerHTML = `<form>
    <div class="dialog-title"><h2 id="parts-title">Add parts bins</h2><button type="button" aria-label="Close">×</button></div>
    <p>Fill open cells without moving your existing bins.</p>
    <div class="row"><label>Width (cells)<input type="number" name="w" required min="1" value="1"></label>
    <label>Depth (cells)<input type="number" name="d" required min="1" value="1"></label>
    <label>Placement<select name="mode"><option value="list">From list</option><option value="fill">Fill open cells</option></select></label></div>
    <div class="list-options">
    <label>Part names, one per line<textarea name="names" rows="5" maxlength="36000" placeholder="M3 screws&#10;M3 nuts&#10;Washers"></textarea></label>
    <div class="row"><label>Copies per name<input name="copies" type="number" required min="1" max="576" value="1"></label><small>Leave names blank for unlabeled bins.</small></div>
    </div>
    <div class="dialog-actions"><span role="status"></span><button type="submit" class="primary">Add bins</button></div>
  </form>`;
  body.append(dialog);
  const form = dialog.querySelector('form'),
    f = form.elements,
    status = form.querySelector('[role=status]');
  dialog.onclose = () => dialog.remove();
  form.querySelector('[aria-label=Close]').onclick = () => dialog.close();
  function preview() {
    const fill = f.mode.value === 'fill';
    form.querySelector('.list-options').hidden = f.copies.disabled = fill;
    const submit = form.querySelector('[type=submit]');
    try {
      const bins = additions(
        plan,
        grids.values(),
        f.w.valueAsNumber,
        f.d.valueAsNumber,
        f.names.value,
        f.copies.valueAsNumber,
        fill,
      );
      status.textContent =
        bins.length +
        (bins.length === 1 ? ' bin' : ' bins') +
        ' · ' +
        bins.length * bins[0].w * bins[0].d +
        ' cells';
      submit.disabled = false;
      return bins;
    } catch (err) {
      status.textContent = err.message;
      submit.disabled = true;
    }
  }
  form.oninput = preview;
  form.onsubmit = (e) => {
    e.preventDefault();
    const bins = preview();
    if (bins) {
      dialog.close();
      apply(bins);
    }
  };
  preview();
  dialog.showModal();
  f.names.focus();
}
