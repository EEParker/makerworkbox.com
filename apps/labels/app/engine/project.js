import { customBed } from '/gridclick/bed.js'
import { zipSync, strToU8 } from '/bins/lib/fflate.js'
const escape = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;')
    .replace(/[\x00-\x1f]/g, ' ')
const meta = (key, v) => `<metadata key="${key}" value="${v}"/>`
export function project(items, { placements, preview, ams, plate_x, plate_y, printer }) {
  let resources = '',
    build = '',
    objects = '',
    instances = '',
    id = 2
  const colors = ['#FFFFFF']
  for (const item of items.values()) {
    const { meshes, label } = item
    const color = label.text_color.toUpperCase()
    if (meshes.length > 1 && !colors.slice(1).includes(color)) colors.push(color)
    if (colors.length > 4) throw Error('Choose at most three marking colors per multicolor plate.')
    const name = escape(label.name || label.text1.text || 'Label')
    item.parent = id + meshes.length
    item.count = 0
    objects += `<object id="${item.parent}">${meta('name', name)}${meta('extruder', 1)}`
    let refs = ''
    meshes.forEach((mesh, n) => {
      const slot = n ? colors.indexOf(color, 1) + 1 : 1
      const title = n ? 'Flush text and icons' : 'Label body'
      if (ams && !preview)
        mesh = mesh.replace(
          / y="([^"]+)" z="([^"]+)"/g,
          (_, y, z) => ` y="${((label.target==='case'?label.nameplate.height:11) - y).toFixed(6)}" z="${((label.target==='case'?2:1.2) - z).toFixed(6)}"`,
        )
      resources += `<object id="${id}" name="${title}" type="model" pid="1" pindex="${slot - 1}">${mesh}</object>`
      objects += `<part id="${id}" subtype="normal_part">${meta('name', title)}${meta('extruder', slot)}${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}</part>`
      refs += `<component objectid="${id++}"/>`
    })
    resources += `<object id="${id++}" name="${name}" type="model"><components>${refs}</components></object>`
    objects += '</object>'
  }
  placements.forEach(({ label_id, x, y }, i) => {
    const item = items.get(label_id)
    build += `<item objectid="${item.parent}" printable="1" transform="1 0 0 0 1 0 0 0 1 ${x} ${y} 0"/>`
    instances += `<model_instance>${meta('object_id', item.parent)}${meta('instance_id', item.count++)}${meta('identify_id', i + 1)}</model_instance>`
  })
  const materials = colors.map((c) => `<base name="PLA" displaycolor="${c}FF"/>`).join('')
  const app = ams
    ? '<metadata name="Application">BambuStudio-2.0.0.0</metadata><metadata name="BambuStudio:3mfVersion">1</metadata>'
    : ''
  const archive = {
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': strToU8(
      `<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${app}<resources><basematerials id="1">${materials}</basematerials>${resources}</resources><build>${build}</build></model>`,
    ),
  }
  if (ams) {
    archive['Metadata/model_settings.config'] = strToU8(
      `<config>${objects}<plate>${meta('plater_id', 1)}${meta('plater_name', 'Flush labels')}${instances}</plate><assemble/></config>`,
    )
    archive['Metadata/project_settings.config'] = strToU8(
      JSON.stringify({
        ...customBed(plate_x ?? 250, plate_y ?? 250, printer),
        filament_diameter: colors.map(() => '1.75'),
        filament_is_support: colors.map(() => '0'),
        filament_colour: colors,
        filament_type: colors.map(() => 'PLA'),
        filament_settings_id: colors.map(() => 'Generic PLA'),
      }),
    )
  }
  return zipSync(archive, { level: 4 })
}
