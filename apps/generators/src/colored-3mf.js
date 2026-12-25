import { zipSync, strToU8 } from './lib/fflate.js';
import { customBed } from '../gridclick/bed.js';

let module;
// Capture just the ledge that ends at the top of the label pocket. Subtract
// the wall section above it so the surrounding wall keeps its body color.
function frameMask(model, { z, range, left, right }, cut, keep) {
  const { Manifold: M, CrossSection: C } = module;
  const above = keep(model.slice(z + 0.02));
  const below = keep(model.slice(z - 0.02));
  let face = keep(below.subtract(above));
  if (range) {
    const [start, end] = range;
    const strip = keep(keep(C.square([right - left, end - start])).translate([left, start]));
    face = keep(face.intersect(strip));
  }
  // Two 0.2 mm layers, above even the shallow adhesive recess.
  const skin = keep(keep(M.extrude(face, 0.45)).translate([0, 0, z - 0.4]));
  if (cut === undefined) return skin;
  const { min, max } = model.boundingBox();
  const cap = keep(
    keep(M.cube([max[0] - min[0] + 2, max[1] - min[1] + 2, max[2] - cut + 1])).translate([
      min[0] - 1,
      min[1] - 1,
      cut,
    ]),
  );
  return keep(cap.add(skin));
}
async function split(bytes, { cut, frame }, preview, previewOnly = false) {
  if (!module) {
    const { default: init } = await import('../gridclick/manifold.js');
    module = await init();
    module.setup();
  }
  const { Manifold, Mesh } = module;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const vertices = [],
    triangles = [],
    indices = new Map();
  for (let p = 96; p < bytes.length; p += 50)
    for (let i = p; i < p + 36; i += 12) {
      const xyz = [0, 4, 8].map((offset) => v.getFloat32(i + offset, true));
      const key = xyz.join(',');
      if (!indices.has(key)) {
        indices.set(key, indices.size);
        vertices.push(...xyz);
      }
      triangles.push(indices.get(key));
    }
  const model = new Manifold(
    new Mesh({
      numProp: 3,
      vertProperties: new Float32Array(vertices),
      triVerts: new Uint32Array(triangles),
    }),
  );
  const temporaries = [];
  const keep = (value) => {
    temporaries.push(value);
    return value;
  };
  let parts = [model];
  try {
    if (frame) parts = model.split(frameMask(model, frame, cut, keep)).reverse();
    else if (cut !== undefined) parts = model.splitByPlane([0, 0, 1], cut).reverse();
    return parts.map((part) => {
      if (part.isEmpty() || part.status() !== 'NoError') throw Error('Cannot split bin at this height.');
      const { vertProperties: points, triVerts: faces } = part.getMesh();
      if (preview)
        preview.push(
          Float32Array.from(
            { length: faces.length * 3 },
            (_, i) => points[faces[Math.floor(i / 3)] * 3 + (i % 3)],
          ),
        );
      if (previewOnly) return;
      const xml = ['<mesh><vertices>'];
      for (let i = 0; i < points.length; i += 3)
        xml.push(`<vertex x="${points[i]}" y="${points[i + 1]}" z="${points[i + 2]}"/>`);
      xml.push('</vertices><triangles>');
      for (let i = 0; i < faces.length; i += 3)
        xml.push(`<triangle v1="${faces[i]}" v2="${faces[i + 1]}" v3="${faces[i + 2]}"/>`);
      return xml.join('') + '</triangles></mesh>';
    });
  } finally {
    for (const part of new Set([model, ...parts, ...temporaries])) part.delete();
  }
}
export async function filamentMeshes(bytes, palette) {
  const preview = [];
  await split(bytes, palette, preview, true);
  return preview;
}
export async function colored3mf(bytes, palette, printer, preview) {
  const meshes = await split(bytes, palette, preview);
  const colors = [palette.body, palette.accent].filter(Boolean);
  const meta = (key, value) => `<metadata key="${key}" value="${value}"/>`;
  const materials = colors.map((c) => `<base name="PLA" displaycolor="${c}FF"/>`).join('');
  const id = meshes.length + 2;
  let objects = '',
    refs = '',
    parts = '';
  meshes.forEach((mesh, i) => {
    const name = i ? 'Top accent' : 'Bin body';
    objects += `<object id="${i + 2}" name="${name}" type="model" pid="1" pindex="${i}">${mesh}</object>`;
    refs += `<component objectid="${i + 2}"/>`;
    parts += `<part id="${i + 2}" subtype="normal_part">${meta('name', name)}${meta('extruder', i + 1)}${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}</part>`;
  });
  const width = printer?.width ?? 256,
    depth = printer?.depth ?? 256;
  const profile = {
    ...customBed(width, depth, printer),
    filament_colour: colors,
    filament_type: colors.map(() => 'PLA'),
    filament_settings_id: colors.map(() => 'Generic PLA'),
    filament_diameter: colors.map(() => '1.75'),
    filament_is_support: colors.map(() => '0'),
  };
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
      '3D/3dmodel.model': strToU8(
        `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">BambuStudio-2.0.0.0</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources><basematerials id="1">${materials}</basematerials>${objects}<object id="${id}" type="model"><components>${refs}</components></object></resources><build><item objectid="${id}" printable="1" transform="1 0 0 0 1 0 0 0 1 ${width / 2} ${depth / 2} 0"/></build></model>`,
      ),
      'Metadata/model_settings.config': strToU8(
        `<config><object id="${id}">${meta('name', 'Bin')}${meta('extruder', 1)}${parts}</object><plate>${meta('plater_id', 1)}<model_instance>${meta('object_id', id)}${meta('instance_id', 0)}${meta('identify_id', 1)}</model_instance></plate><assemble/></config>`,
      ),
      'Metadata/project_settings.config': strToU8(JSON.stringify(profile)),
    },
    { level: 3 },
  );
}
