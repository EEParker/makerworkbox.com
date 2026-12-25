import { photoSize } from './photo-size.js';
import { targets, flatten, dimensions, straighten } from './calibration.js';
import { silhouette } from './silhouette.js';
import { checkTrace, maxVertices } from '../bins/tool-bin.js';

export function photoDialog(parent, accept) {
  const dialog = document.createElement('dialog');
  dialog.className = 'planner-dialog photo-dialog';
  dialog.setAttribute('aria-labelledby', 'photo-title');
  dialog.innerHTML = `
    <div class="dialog-title"><h2 id="photo-title">Trace a tool</h2><button aria-label="Close photo">×</button></div>
    <section class="calibrate">
      <p>Lay the tool flat with space on all sides. Photograph it from directly above. Step back and zoom in to reduce perspective error. Keep all four corners in view.</p>
      <div class="row">
        <label>Reference<select name="reference"><option value="sheet">US Letter grid</option><option value="mat">Cutting mat or ruler grid</option></select></label>
        <a href="/planner/calibration-letter.pdf" download>Download 8½ × 11 grid (PDF)</a>
      </div>
      <p class="print-note">Print at 100% in landscape. Check the 100 mm ruler. The centers of A–D span 240 × 160 mm.</p>
      <section class="mat" hidden>
        <p>Choose a rectangle of grid intersections around your tool. Enter the total distances between corners.</p>
        <div class="row"><label>Units<select name="units"><option value="1">mm</option><option value="25.4">inches</option></select></label>
        <label>Across<input name="across" type="number" step="any" value="200"></label>
        <label>Down<input name="down" type="number" step="any" value="150"></label></div>
      </section>
      <label>Photo (JPEG, PNG or WebP)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
      <small>Your photo stays on this device. Only the outline and measurements are saved.</small>
    </section>
    <section class="trace-step" hidden>
      <div class="row"><label>Outline<select name="method"><option value="find">Find edges</option><option value="manual">Trace by hand</option></select></label>
      <label class="grow">Color threshold<input type="range" name="threshold" min="10" max="180" value="55"></label>
      <button class="back">Change corners</button></div>
    </section>
    <div class="image-editor" hidden>
      <p class="guide"></p>
      <canvas aria-label="Photo with calibration and outline points"></canvas>
      <div class="row">
        <label class="grips align-tool"><input type="checkbox" role="switch" name="straighten">Straighten tool</label><button class="spin">Rotate photo</button><button class="undo-point">Undo point</button><button class="clear-points">Reset points</button>
      </div>
    </div>
    <div class="dialog-actions"><span role="status"></span><button class="primary" disabled>Check scale</button></div>`;
  parent.append(dialog);
  const $ = (s) => dialog.querySelector(s),
    field = (name) => $('[name=' + name + ']');
  const canvas = $('canvas'),
    ctx = canvas.getContext('2d'),
    status = $('[role=status]'),
    next = $('.primary');
  let original,
    flat,
    mmX,
    mmY,
    corners = [],
    outline = [],
    seed,
    drag,
    version = 0;
  // Sample the original pixels, without markers obscuring the target.
  function magnify(pixels, position, scale) {
    const [x, y] = position;
    const r = Math.min(46 * scale, canvas.width / 5, canvas.height / 4);
    if (r < 12) return;
    const cx = x > canvas.width / 2 ? r + 6 * scale : canvas.width - r - 6 * scale;
    const cy = y > canvas.height / 2 ? r + 6 * scale : canvas.height - r - 6 * scale;
    const side = Math.ceil(r / 2);
    const sample = document.createElement('canvas');
    sample.width = sample.height = side;
    sample.getContext('2d').putImageData(pixels, Math.round(side / 2 - x), Math.round(side / 2 - y));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.clip();
    ctx.fillStyle = '#20504c';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.drawImage(sample, -r, -r, 2 * r, 2 * r);
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = '#00322c';
    ctx.stroke();
    ctx.lineWidth = scale;
    ctx.strokeStyle = '#befdeb';
    ctx.stroke();
    ctx.restore();
  }
  const history = [];
  const sheet = () => field('reference').value === 'sheet';
  const manual = () => field('method').value === 'manual';
  const points = () => (flat ? outline : corners);
  const draw = (error = '') => {
    $('.calibrate').hidden = !!flat;
    $('.trace-step').hidden = !flat;
    $('.image-editor').hidden = !original;
    $('.mat').hidden = sheet();
    $('.print-note').hidden = !sheet();
    $('.spin').hidden = !!flat;
    $('.align-tool').hidden = !flat;
    field('threshold').parentElement.hidden = manual();
    $('.undo-point').hidden = !!flat && !manual();
    $('.undo-point').disabled = !history.length;
    next.textContent = flat ? 'Use outline' : 'Check scale';
    next.disabled = true;
    status.textContent = error;
    if (!original) return;
    const pixels = flat || original;
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    ctx.putImageData(pixels, 0, 0);
    const scale = canvas.width / Math.max(250, canvas.getBoundingClientRect().width);
    const pts = flat ? outline.map(([x, y]) => [x * canvas.width, y * canvas.height]) : corners;
    const names = ['top left', 'top right', 'bottom right', 'bottom left'];
    $('.guide').textContent = flat
      ? manual()
        ? 'Tap around the edge. Drag points to adjust. The last point connects to the first.'
        : 'Tap inside the tool. Adjust the threshold to separate it from the background. Choose Trace by hand to adjust the points.'
      : corners.length === 4
        ? 'Check the four corners. Drag any dot to adjust it.'
        : 'Tap the ' +
          names[corners.length] +
          ' corner' +
          (sheet() ? ' (' + 'ABCD'[corners.length] + ').' : '.');
    if (pts.length) {
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y]) => ctx.lineTo(x, y));
      if (flat || pts.length === 4) ctx.closePath();
      ctx.fillStyle = '#00b99b35';
      ctx.fill();
      ctx.lineWidth = 4 * scale;
      ctx.strokeStyle = '#00231e';
      ctx.stroke();
      ctx.lineWidth = 2 * scale;
      ctx.strokeStyle = '#61ffde';
      ctx.stroke();
      if (!flat || manual())
        pts.forEach(([x, y], i) => {
          ctx.beginPath();
          ctx.arc(x, y, (flat ? 4 : 8) * scale, 0, Math.PI * 2);
          ctx.fillStyle = '#045a50';
          ctx.strokeStyle = 'white';
          ctx.fill();
          ctx.stroke();
          if (!flat) {
            ctx.fillStyle = 'white';
            ctx.font = 'bold ' + 11 * scale + 'px system-ui';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('ABCD'[i], x, y);
          }
        });
    }
    if (drag != null && pts[drag]) magnify(pixels, pts[drag], scale);
    if (error) return;
    if (!flat) {
      next.disabled = corners.length !== 4;
      return;
    }
    if (!outline.length) return;
    try {
      const result = (field('straighten').checked ? straighten : dimensions)(outline, mmX, mmY);
      checkTrace(result.points);
      if ([result.width, result.length].some((v) => v < 1 || v > 290))
        throw Error('Use a tool between 1 and 290 mm on each side.');
      status.textContent =
        result.width +
        ' × ' +
        result.length +
        ' mm. Check against the real tool, especially for tall objects.';
      next.disabled = false;
      return result;
    } catch (err) {
      status.textContent = err.message;
    }
  };
  const reset = () => {
    history.length = 0;
    flat = seed = drag = null;
    outline = [];
    corners = original && sheet() ? targets(original) : [];
    draw();
  };
  field('reference').onchange = reset;
  field('photo').onchange = async (e) => {
    const id = ++version;
    const file = e.target.files[0];
    original = null;
    reset();
    if (!file) return;
    let bitmap;
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 ** 2)
        throw Error('Choose a JPEG, PNG or WebP up to 20 MB.');
      status.textContent = 'Reading photo…';
      await photoSize(file);
      if (id !== version || !dialog.open) return;
      bitmap = await createImageBitmap(file);
      if (id !== version || !dialog.open) return;
      const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(k * bitmap.width);
      canvas.height = Math.round(k * bitmap.height);
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      original = ctx.getImageData(0, 0, canvas.width, canvas.height);
      reset();
    } catch (err) {
      if (id === version) draw(err.message);
    } finally {
      bitmap?.close();
    }
  };
  $('.spin').onclick = () => {
    const tmp = document.createElement('canvas');
    tmp.width = original.width;
    tmp.height = original.height;
    tmp.getContext('2d').putImageData(original, 0, 0);
    canvas.width = tmp.height;
    canvas.height = tmp.width;
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(tmp, 0, 0);
    original = ctx.getImageData(0, 0, canvas.width, canvas.height);
    reset();
  };
  const detect = () => {
    outline = [];
    try {
      if (seed) outline = silhouette(flat, seed, field('threshold').valueAsNumber);
      draw();
    } catch (err) {
      draw(err.message);
    }
  };
  field('threshold').oninput = detect;
  field('straighten').onchange = () => draw();
  field('method').onchange = () => {
    seed = null;
    history.length = 0;
    if (!manual()) outline = [];
    draw();
  };
  const locate = (e) => {
    const rect = canvas.getBoundingClientRect(),
      clamp = (v) => Math.max(0, Math.min(0.999999, v));
    return [
      clamp((e.clientX - rect.left) / rect.width) * (flat ? 1 : canvas.width),
      clamp((e.clientY - rect.top) / rect.height) * (flat ? 1 : canvas.height),
    ];
  };
  function remember() {
    if (history.length >= 40) history.shift();
    history.push(points().slice());
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const pos = locate(e);
    if (flat && !manual()) {
      seed = pos;
      detect();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const pts = points();
    let idx = -1,
      best = flat ? 9 : 18;
    pts.forEach(([x, y], i) => {
      const distance = Math.hypot(
        ((x - pos[0]) * rect.width) / (flat ? 1 : canvas.width),
        ((y - pos[1]) * rect.height) / (flat ? 1 : canvas.height),
      );
      if (distance < best) {
        idx = i;
        best = distance;
      }
    });
    if (idx < 0 && pts.length >= (flat ? maxVertices : 4)) {
      status.textContent = flat ? 'Use up to ' + maxVertices + ' points.' : 'Drag a corner to move it.';
      return;
    }
    remember();
    drag = idx < 0 ? pts.length : idx;
    if (idx < 0) pts.push(pos);
    canvas.setPointerCapture(e.pointerId);
    draw();
  };
  canvas.onpointermove = (e) => {
    if (e.isPrimary && drag != null) {
      points()[drag] = locate(e);
      draw();
    }
  };
  canvas.onlostpointercapture = () => {
    drag = null;
    draw();
  };
  $('.undo-point').onclick = () => {
    if (history.length) points().splice(0, points().length, ...history.pop());
    draw();
  };
  $('.clear-points').onclick = () => {
    if (!flat || manual()) remember();
    points().length = 0;
    seed = null;
    draw();
  };
  $('.back').onclick = () => {
    history.length = 0;
    flat = seed = null;
    outline = [];
    draw();
  };
  next.onclick = () => {
    if (!flat) {
      mmX = sheet() ? 240 : field('across').valueAsNumber * Number(field('units').value);
      mmY = sheet() ? 160 : field('down').valueAsNumber * Number(field('units').value);
      try {
        flat = flatten(original, corners, mmX, mmY);
        history.length = 0;
        draw();
        dialog.scrollTop = 0;
      } catch (err) {
        status.textContent = err.message;
      }
    } else {
      const result = draw();
      if (result) {
        dialog.close();
        accept(result);
      }
    }
  };
  $('button[aria-label]').onclick = () => dialog.close();
  dialog.onclose = () => {
    version++;
    original = flat = null;
    dialog.remove();
  };
  dialog.showModal();
  draw();
}
