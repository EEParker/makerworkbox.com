import { customBed } from './bed.js';
import { normalizeProfile } from './compat.js';
import { Zip, ZipDeflate, strToU8 } from '../bins/lib/fflate.js';

const NS = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const types =
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>';
const relationships =
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

// Compress XML in small chunks. Even a five-copy project can exceed the
// browser's maximum string size if all plates are concatenated at once.
function archive() {
  const chunks = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    chunks.push(data);
  });
  function add(name, text) {
    const file = new ZipDeflate(name, { level: 1 });
    zip.add(file);
    if (text !== undefined) file.push(strToU8(text), true);
    return file;
  }
  add('[Content_Types].xml', types);
  add('_rels/.rels', relationships);
  const model = add('3D/3dmodel.model');
  let buffer = '',
    compressionMs = 0;
  return {
    compressed: () => compressionMs,
    write(text) {
      buffer += text;
      if (buffer.length >= 131072) {
        const t = performance.now();
        model.push(strToU8(buffer));
        compressionMs += performance.now() - t;
        buffer = '';
      }
    },
    finish(config, profile) {
      model.push(strToU8(buffer), true);
      add('Metadata/model_settings.config', config);
      add('Metadata/project_settings.config', JSON.stringify(profile));
      zip.end();
      return new Blob(chunks, { type: 'model/3mf' });
    },
  };
}

function visit(bytes, callback) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let p = 96; p < bytes.length; p += 50) {
    for (let j = p; j < p + 36; j += 12)
      callback(
        view.getFloat32(j, true),
        view.getFloat32(j + 4, true),
        view.getFloat32(j + 8, true),
      );
  }
}

// Use one origin for both materials, including asymmetric dovetails.
function bounds(parts) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const { bytes, zOffsets } of parts) {
    const bottom = zOffsets[0],
      top = zOffsets.at(-1);
    visit(bytes, (x, y, z) => {
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], y);
      min[2] = Math.min(min[2], z + bottom);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], y);
      max[2] = Math.max(max[2], z + top);
    });
  }
  const size = max.map((v, i) => v - min[i]);
  if (size.some((n) => !Number.isFinite(n) || n <= 0)) throw Error('Invalid model dimensions.');
  return { min, size };
}

function writeMesh(archive, { bytes, zOffsets, segment, material }, min, steps) {
  const { write, compressed } = archive;
  const start = performance.now();
  const keys = new Map(),
    points = [];
  const faces = new Uint32Array(((bytes.length - 84) / 50) * 3);
  let n = 0;
  visit(bytes, (x, y, z) => {
    const a = (x - min[0]).toFixed(4),
      b = (y - min[1]).toFixed(4),
      c = (z - min[2]).toFixed(4);
    const key = a + ',' + b + ',' + c;
    let index = keys.get(key);
    if (index === undefined) {
      index = points.length;
      keys.set(key, index);
      points.push([a, b, Number(c)]);
    }
    faces[n++] = index;
  });
  keys.clear();
  const indexed = performance.now(),
    prior = compressed();
  steps?.push({ stage: '3MF index', material, segment, ms: indexed - start });
  write('<mesh><vertices>');
  for (const dz of zOffsets) {
    for (const [x, y, z] of points) write(`<vertex x="${x}" y="${y}" z="${(z + dz).toFixed(4)}"/>`);
  }
  write('</vertices><triangles>');
  for (let copy = 0; copy < zOffsets.length; copy++) {
    const base = copy * points.length;
    for (let j = 0; j < n; j += 3) {
      const a = base + faces[j],
        b = base + faces[j + 1],
        c = base + faces[j + 2];
      if (a !== b && b !== c && c !== a) write(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
  }
  write('</triangles></mesh>');
  const zipMs = compressed() - prior;
  steps?.push(
    { stage: '3MF XML', material, segment, ms: Math.max(0, performance.now() - indexed - zipMs) },
    { stage: '3MF compression', material, segment, ms: zipMs },
  );
}

const meta = (key, value) => `<metadata key="${key}" value="${value}"/>`;
function partSettings(id, body) {
  const values = {
    name: body ? 'BODY' : 'PEEL',
    matrix: '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1',
    extruder: body ? 1 : 2,
    ...(body
      ? { top_shell_layers: 3, bottom_shell_layers: 3, sparse_infill_pattern: 'concentric' }
      : {
          top_surface_pattern: 'concentric',
          bottom_surface_pattern: 'concentric',
          sparse_infill_pattern: 'concentric',
          wall_loops: 1,
          infill_wall_overlap: '10%',
        }),
    sparse_infill_density: '100%',
    skeleton_infill_density: '100%',
    skin_infill_density: '100%',
  };
  return (
    `<part id="${id}" subtype="normal_part">` +
    Object.entries(values)
      .map(([k, v]) => meta(k, v))
      .join('') +
    '</part>'
  );
}

// Strip the source machine preset before applying the custom bed.
const machine = /^(printer_|print_settings_id|nozzle_diameter|extruder_type|printable_|wipe_tower_)/;
function projectSettings(s, profiles, peel, depth, count) {
  const custom = s.printer === 'custom';
  const pairs = profiles[custom ? 'x1c' : s.printer];
  const profile = { ...pairs['PLA-PETG'], ...pairs[s.body_material + '-' + peel] };
  profile.layer_height = profile.initial_layer_print_height = String(s.original_layer);
  if (custom) {
    for (const key of Object.keys(profile)) if (machine.test(key)) delete profile[key];
    const [w,d] = s.bed_size.map((n,i)=>Math.max(n+10,s.printer_bed[i]));
    Object.assign(profile,customBed(w,d,s.device));
    profile.filament_settings_id = profile.filament_type.map((type,i) =>
      profile.filament_is_support[i] === '1' ? 'Bambu Support For PLA/PETG' : 'Generic ' + type);
    return normalizeProfile(profile);
  }
  profile.wipe_tower_x = Array(count).fill(profile.wipe_tower_x[0]);
  // Reserve the rear strip on H3C. A front tower intersects large baseplates.
  const y = depth + 5;
  profile.wipe_tower_y = Array(count).fill(
    s.printer === 'h3c' ? profile.wipe_tower_y[0] : Number.isInteger(y) ? y.toFixed(1) : String(y),
  );
  return normalizeProfile(profile);
}

export function project(state, s, presets, profiles, progress) {
  const plates = Map.groupBy(state.models, (m) => m.segment);
  if (!plates.size || plates.size > 36) throw Error('Choose between 1 and 36 build plates.');
  const stream = archive();
  const { write, finish } = stream;
  const custom = s.printer === 'custom';
  const bed = s.bed_size.map((n, i) => Math.max(n + 10, s.printer_bed?.[i] ?? 0));
  const preset = custom ? { bed_size: s.bed_size, volume: [...bed, 1000] } : presets[s.printer];
  const split = preset.bed_size.map((max, i) => Math.min(max, s.bed_size[i]));
  if (split.some((n, i) => n !== s.bed_size[i]))
    state.warnings.push(
      'The split area exceeds the printer preset. Check every plate before slicing.',
    );
  const [width, depth, height] = preset.volume;
  const dual = s.printer === 'x2d';
  const cols = Math.ceil(Math.sqrt(plates.size));
  const body = s.body_material;
  const peel = s.peel_material === 'auto' ? (body === 'PLA' ? 'PETG' : 'PLA') : s.peel_material;
  write(`<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="${NS}">
    <metadata name="Application">BambuStudio-2.0.0.0</metadata>
    <metadata name="BambuStudio:3mfVersion">1</metadata>
    <metadata name="Designer">GridClick generator</metadata>
    <metadata name="Title">Gridfinity drawer kit</metadata>
    <metadata name="Description">All build plates; verify your printer and filament profiles before slicing.</metadata>
    <resources><basematerials id="1"><base name="${body}" displaycolor="#4288CCFF"/><base name="${peel}" displaycolor="#F2A43AFF"/></basematerials>`);
  let id = 2,
    i = 0,
    build = '',
    plateXML = '',
    objects = '';
  for (const [segment, parts] of plates) {
    const name = 'Segment ' + (segment + 1);
    progress('Packaging plate ' + (i + 1) + ' of ' + plates.size + '…', i);
    const { min, size } = bounds(parts);
    if (size.some((n, j) => n > [...s.bed_size, height][j] + 0.05))
      state.warnings.push(name + ' exceeds the selected bed dimensions.');
    const parent = id + parts.length;
    let components = '';
    objects += '<object id="' + parent + '">' + meta('name', name) + meta('extruder', 1);
    for (const part of parts) {
      const isBody = part.material === 'body';
      objects += partSettings(id, isBody);
      components += '<component objectid="' + id + '"/>';
      write(
        `<object id="${id++}" type="model" name="${isBody ? 'BODY' : 'PEEL'}" pid="1" pindex="${isBody ? 0 : 1}">`,
      );
      writeMesh(stream, part, min, state.stats?.steps);
      write('</object>');
    }
    objects += '</object>';
    write(
      `<object id="${id++}" type="model" name="${name}"><components>${components}</components></object>`,
    );
    const x =
      (i % cols) * (dual ? 256 : width) * 1.2 + (dual ? 20.5 : 0) + 5 + (split[0] - size[0]) / 2;
    const y = -Math.floor(i / cols) * depth * 1.2 + 5 + (split[1] - size[1]) / 2;
    build += `<item objectid="${parent}" transform="1 0 0 0 1 0 0 0 1 ${x.toFixed(5)} ${y.toFixed(5)} 0" printable="1"/>`;
    plateXML +=
      '<plate>' +
      meta('plater_id', i + 1) +
      meta('plater_name', name) +
      meta('locked', false) +
      '<model_instance>' +
      meta('object_id', parent) +
      meta('instance_id', 0) +
      meta('identify_id', i + 1) +
      '</model_instance></plate>';
    i++;
  }
  write('</resources><build>' + build + '</build></model>');
  const end = performance.now();
  const blob = finish(
    '<config>' + plateXML + objects + '<assemble/></config>',
    projectSettings(s, profiles, peel, split[1], plates.size),
  );
  state.stats?.steps.push({ stage: 'Finalize ZIP', ms: performance.now() - end });
  return blob;
}
