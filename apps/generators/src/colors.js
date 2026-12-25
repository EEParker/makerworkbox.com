export const colorDefaults = { paint: 'plain', bodyColor: '#ffffff', accent: '#2854bf', band: 3 };
export function colorFields(hf) {
  return `<label>Color layout<select name="paint">
    <option value="plain">Default filament</option><option value="single">One color</option>
    <option value="rim">${hf ? 'Top rim' : 'Stacking lip'}</option>
    <option value="labelRim">${hf ? 'Top rim' : 'Lip'} + label rim</option>
    <option value="shelf">Above label shelf</option><option value="band">Custom top band</option>
  </select></label>
  <label hidden>Body<input type="color" name="bodyColor" value="#ffffff"></label>
  <label hidden>Accent<input type="color" name="accent" value="#2854bf"></label>
  <label hidden>Band (mm)<input type="number" name="band" min="0.2" step="0.1" value="3"></label>`;
}
export function showColors(container) {
  const field = (name) => container.querySelector('[name=' + name + ']');
  const mode = field('paint').value;
  field('bodyColor').parentElement.hidden = mode === 'plain';
  field('accent').parentElement.hidden = ['plain', 'single'].includes(mode);
  field('band').parentElement.hidden = mode !== 'band';
}
export function colors(s, hf) {
  if (!s.paint || s.paint === 'plain') return null;
  const { bodyColor, accent, paint, band } = s;
  if (![bodyColor, accent].every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)))
    throw Error('Choose valid filament colors.');
  const body = bodyColor.toUpperCase();
  if (paint === 'single' || body === accent.toUpperCase()) return { body };
  const h = hf ? s.height : s.height * 7;
  const lip = !hf && s.lip !== 'none';
  const top = h + (lip ? 3.74 : 0);
  if (paint === 'rim' && !hf && !lip) throw Error('Choose a stacking lip or use a custom color band.');
  // Match the top of the shelf, including on bins where the label is omitted.
  // The HF outer rim has a straight land above the supporting ramp.
  const land = s.label === 'none' ? 1.6 : 1.5 + (s.label === 'v2' ? 1.5 : 0.5) + s.wall + 0.1;
  if (paint === 'labelRim') {
    const label = hf ? s.label !== 'none' : s.style !== 'disabled';
    if (!label && !hf && !lip) return { body };
    if (hf)
      return {
        body,
        accent: accent.toUpperCase(),
        cut: h - (label ? 1.5 : land),
        ...(label ? { frame: { z: h - 1.5 } } : {}),
      };
    const shelfZ = h - 0.79;
    const cut = lip ? h : undefined;
    // Limit the accent to the label wall. Divider tops can share the same Z.
    const reach =
      s.style === 'adhesive' ? Number(s.ledge === 'custom' ? s.customTape : s.ledge) + 6 : 16;
    const start = s.depth * 21 - reach;
    const half = (s.position === 'fill' ? s.width : s.units) * 21;
    const offset = (s.width * 21 - half) * (s.position === 'left' ? -1 : s.position === 'right' ? 1 : 0);
    return {
      body,
      accent: accent.toUpperCase(),
      cut,
      ...(label
        ? {
            frame: {
              z: shelfZ,
              left: offset - half,
              right: offset + half,
              range: s.wall === 'front' ? [-200, -start] : [start, 200],
            },
          }
        : {}),
    };
  }
  const cut =
    paint === 'shelf'
      ? h - (hf ? 1.5 : 0.79)
      : paint === 'rim'
        ? hf
          ? h - land
          : h
        : paint === 'band'
          ? top - band
          : NaN;
  if (!Number.isFinite(cut) || cut < 0.2 || top - cut < 0.19999)
    throw Error('Choose a band shorter than the bin height.');
  return { body, accent: accent.toUpperCase(), cut };
}
