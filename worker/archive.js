// Check the ZIP index without inflating untrusted data. Reject split or ZIP64 archives.
export function hasModel(tail, size) {
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true)
  const end = tail.length - 22
  if (end < 0 || u32(end) !== 0x06054b50 || u16(end + 20)) return false
  if (u32(end + 4) !== 0 || u16(end + 8) !== u16(end + 10)) return false
  let pos = end - u32(end + 12)
  if (pos < 0 || u32(end + 16) !== size - tail.length + pos) return false
  const required = new Set(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model'])
  const allowed = new Set([
    ...required,
    'Metadata/model_settings.config',
    'Metadata/project_settings.config',
    'Metadata/custom_gcode_per_layer.xml',
  ])
  const decoder = new TextDecoder()
  for (let i = 0; i < u16(end + 10); i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 8) & 1) return false
    const n = u16(pos + 28)
    if (!n || n >= 64 || !u32(pos + 24) || ![0, 8].includes(u16(pos + 10))) return false
    const name = decoder.decode(tail.subarray(pos + 46, pos + 46 + n))
    if (!allowed.delete(name) || u32(pos + 42) + 30 + n + u32(pos + 20) > u32(end + 16)) return false
    if (name !== '3D/3dmodel.model' && u32(pos + 24) > 4 * 1024 * 1024) return false
    required.delete(name)
    pos += 46 + n + u16(pos + 30) + u16(pos + 32)
  }
  return pos === end && !required.size
}
