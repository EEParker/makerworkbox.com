// Bound decoded pixels before constructing a bitmap. Encoded byte count alone is insufficient.
function size(view, type) {
  const u8 = (i) => view.getUint8(i),
    u16 = (i) => view.getUint16(i),
    u32 = (i) => view.getUint32(i);
  if (view.byteLength < 30) return;
  if (type === 'image/png' && u32(0) === 0x89504e47 && u32(12) === 0x49484452) return [u32(16), u32(20)];
  if (type === 'image/webp' && u32(0) === 0x52494646 && u32(8) === 0x57454250) {
    const little = (i) => view.getUint16(i, true);
    if (u32(12) === 0x56503858)
      return [little(24) + 65536 * u8(26) + 1, little(27) + 65536 * u8(29) + 1];
    if (u32(12) === 0x56503820) return [little(26) & 16383, little(28) & 16383];
    if (u32(12) === 0x5650384c) {
      const packed = view.getUint32(21, true);
      return [(packed & 16383) + 1, ((packed >>> 14) & 16383) + 1];
    }
  }
  if (type === 'image/jpeg' && u16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < view.byteLength && u8(i++) === 255) {
      while (i < view.byteLength - 8 && u8(i) === 255) i++;
      const code = u8(i++),
        length = u16(i);
      if (length < 2 || code === 0xda) break;
      if ([0xc0, 0xc1, 0xc2].includes(code)) return [u16(i + 5), u16(i + 3)];
      i += length;
    }
  }
}
export async function photoSize(file) {
  const view = new DataView(await file.slice(0, 1024 * 1024).arrayBuffer());
  const [w, h] = size(view, file.type) ?? [];
  if (!w || !h)
    throw Error('Couldn’t read the photo dimensions. Save it as a JPEG or PNG and try again.');
  if (w * h > 32000000 || Math.max(w, h) > 12000)
    throw Error('Resize your photo to 32 megapixels or less, up to 12,000 pixels per side.');
}
