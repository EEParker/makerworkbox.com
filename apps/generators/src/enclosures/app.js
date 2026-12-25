import { mountGenerator } from '../generator.js';
import { boards, design, library } from './model.js';
import { unzipSync } from '../lib/fflate.js';

const $ = (selector) => document.querySelector(selector);
const form = $('form'),
  board = $('#board'),
  part = $('#part'),
  layers = $('#layers'),
  queue = $('#queue'),
  cad = $('#cad');
const buttons = [...document.querySelectorAll('[data-format]')];
for (const [id, [name]] of Object.entries(boards)) board.add(new Option(name, id));
cad.hidden = !parent.editModel;
queue.hidden = !parent.enqueuePrint || window.frameElement?.id === 'scad-draft';
const status = (text) => {
  $('#status').textContent = text;
  $('#generation').hidden = text !== 'Generating…';
};
const generator = mountGenerator('./worker.js', $('#scene'), buttons, status);
let timer,
  revision = 0;
function fields(row) {
  return Object.fromEntries(
    [...row.querySelectorAll('input,select')].map((el) => [
      el.name,
      el.type === 'number' ? el.valueAsNumber : el.value,
    ]),
  );
}
function addLayer(data = {}) {
  const row = document.createElement('fieldset');
  const number = (name, title, n, min = 0) =>
    '<label>' +
    title +
    '<input type="number" step=".01" name="' +
    name +
    '" min="' +
    min +
    '" max="100" required value="' +
    n +
    '"></label>';
  row.innerHTML = `<legend></legend>
  <label>Label<input name="label" placeholder="HAT or spacer" maxlength="48"></label>
  ${number('rise', 'Added height', 10)}
  <label>Port opening<select name="side"><option value="none">None · height only</option><option value="front">Front (+Y)</option><option value="rear">Rear (−Y)</option><option value="left">Left (−X)</option><option value="right">Right (+X)</option></select></label>
  <div class="port"><div class="pair">${number('width', 'Width', 16, 1)}${number('height', 'Height', 8, 1)}</div>
  <div class="pair">${number('across', 'Along wall', 20)}${number('up', 'Above seam', 12)}</div>
  <p>Measure to the opening center from the left edge on front and rear walls, or from the rear edge on side walls. Use the outside corners in top view.</p></div>
  <button class="link" type="button">Remove layer</button>`;
  for (const el of row.querySelectorAll('input,select'))
    if (Object.hasOwn(data, el.name)) el.value = data[el.name];
  row.querySelector('button').onclick = () => {
    row.remove();
    update();
  };
  layers.append(row);
  return row;
}
let validQuery;
window.captureEnclosure = () => {
  if (!validQuery) throw Error('Check the SBC case measurements before saving.');
  return validQuery;
};
function update() {
  validQuery = undefined;
  const id = ++revision;
  clearTimeout(timer);
  generator.reset();
  queue.disabled = true;
  queue.onclick = null;
  cad.disabled = true;
  const rows = [...layers.children];
  rows.forEach((row, i) => {
    row.querySelector('legend').textContent = 'Layer ' + (i + 1);
    const hidden = row.querySelector('select').value === 'none';
    row.querySelector('.port').hidden = hidden;
    for (const input of row.querySelectorAll('.port input')) input.disabled = hidden;
  });
  $('#add').disabled = rows.length >= 8;
  const input = { board: board.value, part: part.value, layers: rows.map(fields) };
  const [title, w, d, h] = boards[input.board];
  $('#summary').textContent = title;
  $('#measure').textContent = '';
  $('#hint').textContent =
    {
      rpi4b: 'Leave the PoE+ fan clear. Measure the HDMI adapter separately.',
      rpi5: 'Check your M.2 board revision and PCIe ribbon clearance.',
      rak19007: 'Allow for your radio module, antenna lead and battery.',
      'nodemcu-32s': 'Check the board width and USB socket against your revision.',
    }[input.board] ?? 'Check the GPIO header and any soldered connectors.';
  $('#dimensions').textContent = '';
  if (!form.checkValidity()) return status('Check the layer measurements.');
  let model;
  try {
    model = design(input);
  } catch (error) {
    return status(error.message);
  }
  $('#dimensions').textContent =
    w + ' × ' + d + ' mm · ' + +(h + model.settings.case_offset_tz).toFixed(2) + ' mm above seam';
  const params = new URLSearchParams({
    board: input.board,
    part: input.part,
    layers: JSON.stringify(input.layers),
  });
  history.replaceState(null, '', '?' + params);
  validQuery = location.search;
  status('Generating…');
  timer = setTimeout(
    () =>
      generator.build(input, (result, shown) => {
        if (id !== revision) return;
        const preview = input.part === 'assembly';
        cad.disabled = preview;
        if (!preview && !queue.hidden) {
          queue.disabled = false;
          queue.onclick = async () => {
            queue.disabled = true;
            try {
              await parent.enqueuePrint({
                kind: 'bin',
                name: title + ' · ' + part.selectedOptions[0].text,
                blob: new Blob([result.project], { type: 'model/3mf' }),
              });
            } catch (error) {
              if (id === revision) status(error.message);
            } finally {
              if (id === revision) queue.disabled = false;
            }
          };
        }
        $('#measure').textContent = preview
          ? 'Open assembly'
          : result.summary.max.map((v, i) => +(v - result.summary.min[i]).toFixed(2)).join(' × ') +
            ' mm';
        status(
          !shown
            ? '3D preview unavailable'
            : preview
              ? 'Preview only · Select a print layout to download'
              : 'Ready',
        );
        cad.onclick = async () => {
          cad.disabled = true;
          try {
            const response = await fetch('./boards.zip');
            if (!response.ok) throw Error('Board library unavailable.');
            const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
            if (id !== revision) return;
            parent.editModel({
              ...model,
              name: 'Enclosure-' + input.board,
              library,
              files,
              choices: {
                sbc_model: '// [' + Object.keys(boards).join(',') + ']',
                output_part: '// [platter,top,bottom]',
              },
              template: { hash: '#enclosures', query: params.toString(), origin: window.frameElement },
            });
          } catch (error) {
            status(error.message);
          } finally {
            if (id === revision) cad.disabled = false;
          }
        };
      }),
    250,
  );
}
const params = new URLSearchParams(location.search);
if (Object.hasOwn(boards, params.get('board'))) board.value = params.get('board');
if ([...part.options].some((o) => o.value === params.get('part'))) part.value = params.get('part');
try {
  const saved = JSON.parse(params.get('layers') || '[]');
  if (Array.isArray(saved))
    for (const row of saved.slice(0, 8)) if (row && typeof row === 'object') addLayer(row);
} catch {
  status('Check the layer settings.');
}
$('#add').onclick = () => {
  const row = addLayer();
  update();
  row.querySelector('input').focus();
};
form.oninput = (e) => {
  if (e.target.name !== 'label') update();
};
form.onchange = (e) => {
  if (e.target.name === 'label') update();
};
form.onsubmit = (e) => e.preventDefault();
update();
