// Input is limited to the three internal 3MF writers. Keep big meshes as XML
// strings rather than allocating a DOM node per triangle in the browser.
import { customBed } from './gridclick/bed.js';
import { unzipSync, zipSync, strFromU8, strToU8 } from './bins/lib/fflate.js';
const meta = (key, value) => '<metadata key="' + key + '" value="' + value + '"/>';
const origin = (i, n, w, d) => [
  (i % Math.ceil(Math.sqrt(n))) * w * 1.2,
  -Math.floor(i / Math.ceil(Math.sqrt(n))) * d * 1.2,
];
const identity = '1 0 0 0 1 0 0 0 1 ';
function bounds(xml) {
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map(() => -Infinity);
  for (const m of xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], +m[i + 1]);
      hi[i] = Math.max(hi[i], +m[i + 1]);
    }
  }
  if (![...lo, ...hi].every(Number.isFinite)) throw Error('Cannot measure this model.');
  return { lo, w: hi[0] - lo[0], d: hi[1] - lo[1], h: hi[2] - lo[2] };
}
// Largest first. Split unused space into a right strip and a back rectangle.
function arrange(bins, width, depth, margin) {
  const trays = [];
  for (const bin of bins.sort((a, b) => b.w * b.d - a.w * a.d)) {
    let { w, d, lo, id } = bin;
    let spot, tray;
    for (const t of trays) {
      spot = t.free.find((r) => (w <= r.w && d <= r.d) || (d <= r.w && w <= r.d));
      if (spot) {
        tray = t;
        break;
      }
    }
    if (!spot) {
      spot = { x: margin, y: 5, w: width - margin - 5, d: depth - 10 };
      if ((w > spot.w || d > spot.d) && (d > spot.w || w > spot.d))
        throw Error(
          'A ' +
            Math.ceil(w) +
            ' × ' +
            Math.ceil(d) +
            ' mm bin exceeds the usable bed. Check printer size.',
        );
      tray = { free: [spot], items: [], name: 'Bins' };
      trays.push(tray);
    }
    const { x, y } = spot;
    const rotate = w > spot.w || d > spot.d;
    tray.items.push(
      rotate
        ? { id, rotate, x: x + lo[1] + d, y: y - lo[0], z: -lo[2] }
        : { id, x: x - lo[0], y: y - lo[1], z: -lo[2] },
    );
    if (rotate) [w, d] = [d, w];
    tray.free.splice(
      tray.free.indexOf(spot),
      1,
      { x: x + w + 4, y, w: spot.w - w - 4, d },
      { x, y: y + d + 4, w: spot.w, d: spot.d - d - 4 },
    );
  }
  return trays;
}
async function pack({ jobs, width, depth, margin, layer, printer }) {
  let next = 2,
    resources = '',
    config = '',
    archive,
    stackLayer;
  const plates = [],
    bins = [],
    materials = [];
  const credits = new Set();
  const flush = new Map();
  let tower = false;
  let machine = customBed(width,depth,printer);
  const slot = (type, color, support = '0', preset = 'Generic ' + type) => {
    let n = materials.findIndex(
      (m) => m.type === type && m.color === color && m.preset === preset && m.support === support,
    );
    if (n === -1) n = materials.push({ type, color, support, preset }) - 1;
    return n;
  };
  for (const [index, job] of jobs.entries()) {
    postMessage({ step: index, text: 'Packing ' + job.name });
    const files = unzipSync(new Uint8Array(await job.blob.arrayBuffer()));
    const text = (path) => (files[path] ? strFromU8(files[path]) : '');
    const model = text('3D/3dmodel.model');
    const credit = model.match(/<metadata name="Attribution">[^<]+<\/metadata>/)?.[0];
    if (credit) credits.add(credit);
    const settings = text('Metadata/model_settings.config');
    const profile = JSON.parse(text('Metadata/project_settings.config') || '{}');
    archive = {
      '[Content_Types].xml': files['[Content_Types].xml'],
      '_rels/.rels': files['_rels/.rels'],
    };
    let objects = model.match(/<resources>([\s\S]*?)<\/resources>/)?.[1];
    if (!objects) throw Error('Missing model resources.');
    if (job.kind === 'bin' && !settings) {
      const id = next++;
      const box = bounds(objects);
      if (printer && box.h > printer.height + 0.01)
        throw Error('Bin exceeds the selected printer build height.');
      const filament = slot('PLA', '#409885');
      resources += objects.replace(
        '<object id="1"',
        '<object id="' + id + '" name="Bin" pid="1" pindex="' + filament + '"',
      );
      config +=
        '<object id="' + id + '">' + meta('name', 'Bin') + meta('extruder', filament + 1) + '</object>';
      if(job.pauseLayer){
        if(!(job.pauseLayer>=0.1&&job.pauseLayer<=0.32) || (stackLayer && stackLayer!==job.pauseLayer))
          throw Error('Queue different pause layer heights separately.');
        stackLayer=job.pauseLayer;
        for(let i=0;i<job.qty;i++) plates.push({...arrange([{id,...box}],width,depth,margin)[0],name:job.name});
      }else for (let i = 0; i < job.qty; i++) bins.push({ id, ...box });
      continue;
    }
    if (job.kind === 'base' && profile.layer_height) {
      if (profile.printer_model && profile.printer_model !== 'Custom') {
        if (machine.printer_model !== 'Custom' && machine.printer_model !== profile.printer_model)
          throw Error('Queue baseplates for different printers separately.');
        machine = Object.fromEntries(Object.entries(profile).filter(([key]) =>
          /^(printer_|print_settings_id|nozzle_diameter|extruder_type|printable_)/.test(key)));
      }
      const h = +profile.layer_height;
      if (stackLayer && stackLayer !== h)
        throw Error('Baseplates use different layer heights. Queue them separately.');
      stackLayer = h;
    }
    const slots = Array.from(objects.matchAll(/<base name="([^"]+)" displaycolor="([^"]+)"/g), (m, i) =>
      slot(
        profile.filament_type?.[i] ?? m[1],
        m[2].slice(0, 7),
        profile.filament_is_support?.[i],
        profile.filament_settings_id?.[i],
      ),
    );
    if (profile.enable_prime_tower === '1') tower = true;
    if (profile.flush_volumes_matrix)
      slots.forEach((from, i) =>
        slots.forEach((to, j) => {
          const key = from + ',' + to;
          const volume = Number(profile.flush_volumes_matrix[i * slots.length + j]);
          if (Number.isFinite(volume)) flush.set(key, Math.max(flush.get(key) ?? 0, volume));
        }),
      );
    const ids = new Map(Array.from(objects.matchAll(/<object id="(\d+)"/g), (m) => [m[1], next++]));
    const remap = (s) =>
      s.replace(
        /(<(?:object|part) id="|<component objectid=")(\d+)"/g,
        (_, prefix, id) => prefix + ids.get(id) + '"',
      );
    resources += remap(objects.replace(/<basematerials[^>]*>[\s\S]*?<\/basematerials>/, '')).replace(
      /pindex="(\d+)"/g,
      (_, i) => 'pindex="' + slots[i] + '"',
    );
    config += remap(
      [...settings.matchAll(/<object id="[\s\S]*?<\/object>/g)].map((m) => m[0]).join(''),
    ).replace(
      /key="extruder" value="(\d+)"/g,
      (_, i) => 'key="extruder" value="' + (slots[i - 1] + 1) + '"',
    );
    const items = [...model.matchAll(/<item objectid="(\d+)"[^>]*transform="([^"]+)"/g)];
    if (!items.length) throw Error('No printable objects.');
    if (job.kind==='bin') {
      const id=ids.get(items[0][1]);
      const box=bounds(objects);
      if (printer && box.h>printer.height+0.01) throw Error('Bin exceeds the selected printer build height.');
      for (let i=0;i<job.qty;i++) bins.push({id,...box});
      continue;
    }
    const isBase = job.kind === 'base';
    if (!isBase && (job.width > width || job.depth > depth))
      throw Error('Label plate exceeds this bed. Rebuild labels for the smaller printer.');
    const groups = isBase ? items.map((m) => [m]) : [items];
    if (isBase && (Math.abs(job.width - width) > 0.1 || Math.abs(job.depth - depth) > 0.1))
      throw Error(
        'Use the baseplate printer bed (' +
          job.width +
          ' × ' +
          job.depth +
          ' mm) or rebuild the baseplate.',
      );
    for (let copy = 0; copy < job.qty; copy++)
      groups.forEach((group, i) => {
        const [ox, oy] = origin(i, groups.length, width, depth);
        const tray = { name: isBase ? 'Baseplate' : 'Labels', items: [] };
        for (const [, ref, matrix] of group) {
          const [x, y, z] = matrix.split(' ').slice(-3).map(Number);
          if (!ids.has(ref) || ![x, y, z].every(Number.isFinite)) throw Error('Invalid placement.');
          tray.items.push({ id: ids.get(ref), x: x - ox, y: y - oy, z });
        }
        plates.push(tray);
      });
  }
  plates.push(...arrange(bins, width, depth, margin));
  if (!plates.length || plates.length > 36) throw Error('Use 1–36 build plates. Split larger queues.');
  if (materials.length > 16) throw Error('Use at most 16 filament slots.');
  if (!materials.length) slot('PLA', '#409885');
  let build = '',
    identify = 1;
  const counts = new Map();
  plates.forEach(({ items, name }, i) => {
    const [ox, oy] = origin(i, plates.length, width, depth);
    config +=
      '<plate>' +
      meta('plater_id', i + 1) +
      meta('plater_name', name.includes('Pause after layer')?name:name + ' ' + (i + 1)) +
      meta('locked', false);
    for (const { id, x, y, z, rotate } of items) {
      const n = counts.get(id) || 0;
      counts.set(id, n + 1);
      build +=
        '<item objectid="' +
        id +
        '" printable="1" transform="' +
        (rotate ? '0 1 0 -1 0 0 0 0 1 ' : identity) +
        [x + ox, y + oy, z].join(' ') +
        '"/>';
      config +=
        '<model_instance>' +
        meta('object_id', id) +
        meta('instance_id', n) +
        meta('identify_id', identify++) +
        '</model_instance>';
    }
    config += '</plate>';
  });
  postMessage({ step: jobs.length, text: 'Compressing ' + plates.length + ' plates…' });
  const bases = materials
    .map((m) => '<base name="' + m.type + '" displaycolor="' + m.color + 'FF"/>')
    .join('');
  const types = strFromU8(archive['[Content_Types].xml']);
  if (!types.includes('Extension="config"'))
    archive['[Content_Types].xml'] = strToU8(
      types.replace(
        '</Types>',
        '<Default Extension="config" ContentType="application/octet-stream"/></Types>',
      ),
    );
  archive['3D/3dmodel.model'] = strToU8(
    '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">BambuStudio-2.0.0.0</metadata><metadata name="BambuStudio:3mfVersion">1</metadata>' +
      [...credits].join('') + '<resources><basematerials id="1">' +
      bases +
      '</basematerials>' +
      resources +
      '</resources><build>' +
      build +
      '</build></model>',
  );
  archive['Metadata/model_settings.config'] = strToU8('<config>' + config + '<assemble/></config>');
  archive['Metadata/project_settings.config'] = strToU8(
    JSON.stringify({
      ...machine,
      layer_height: String(stackLayer || layer),
      initial_layer_print_height: String(stackLayer || layer),
      filament_type: materials.map((m) => m.type),
      filament_colour: materials.map((m) => m.color),
      filament_settings_id: materials.map((m) => m.preset),
      filament_diameter: materials.map(() => '1.75'),
      filament_is_support: materials.map((m) => m.support),
      ...(tower ? { enable_prime_tower: '1' } : {}),
      ...(flush.size
        ? {
            flush_volumes_matrix: materials.flatMap((_, i) =>
              materials.map((__, j) =>
                String(i === j ? 0 : (flush.get(i + ',' + j) ?? Math.max(...flush.values()))),
              ),
            ),
          }
        : {}),
    }),
  );
  return {
    blob: new Blob([zipSync(archive, { level: 2 })], { type: 'model/3mf' }),
    plates: plates.length,
    slots: materials.length,
  };
}
self.onmessage = async ({ data }) => {
  try {
    postMessage(await pack(data));
  } catch (e) {
    postMessage({ error: e.message });
  }
};
