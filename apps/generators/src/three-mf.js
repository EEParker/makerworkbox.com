import { zipSync, strToU8 } from './lib/fflate.js';

// Binary STL stores every vertex three times or more. Index identical positions
// so adjacent triangles share vertices in the 3MF solid.
export function make3mf(bytes, attribution = '') {
  const credit = attribution ? '<metadata name="Attribution">' +
    attribution.replaceAll('&','&amp;').replaceAll('<','&lt;') + '</metadata>' : '';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const vertices = [],
    triangles = [],
    index = new Map();
  function vertex(p) {
    const x = view.getFloat32(p, true),
      y = view.getFloat32(p + 4, true),
      z = view.getFloat32(p + 8, true);
    const key = [x, y, z].join(',');
    if (!index.has(key)) {
      index.set(key, vertices.length);
      vertices.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
    }
    return index.get(key);
  }
  for (let p = 96; p < bytes.length; p += 50)
    triangles.push(`<triangle v1="${vertex(p)}" v2="${vertex(p + 12)}" v3="${vertex(p + 24)}"/>`);
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
      '3D/3dmodel.model': strToU8(
        `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${credit}<resources><object id="1" type="model"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`,
      ),
    },
    { level: 3 },
  );
}
