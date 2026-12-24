// Dashboard only. Sends a label request to Label Planner, open or not.
// With texts the labels are added. Without, `count` blank drafts open for editing.
window.makeLabels = ({ system, units, texts = [], count = 1, nameplate, title, size, widths }) => {
  if (!['gf', 'hf', 'case'].includes(system)) throw Error('Choose a supported label system.');
  if (!Number.isFinite(units) || units < 0.25 || units > 8) throw Error('Choose a label width from 0.25 to 8 units.');
  if (!Array.isArray(texts) || texts.length > 200) throw Error('Send at most 200 labels at once.');
  if (!Number.isInteger(count) || count < 1 || count > 200) throw Error('Choose 1 to 200 labels.');
  const lines = texts.map((t) => String(t).trim()).filter(Boolean);
  if (lines.some((t) => t.length > 200)) throw Error('Use at most 200 characters per label.');
  if (widths && (!Array.isArray(widths) || widths.length!==lines.length ||
      widths.some(n=>!Number.isFinite(n) || n<0.25 || n>8))) throw Error('Check the label widths.');
  // The id makes each request distinct, so repeated requests still raise a storage event.
  sessionStorage.setItem('makerworkbox.handoff',
    JSON.stringify({ id: crypto.randomUUID(), system, units, texts: lines, count, widths, nameplate, title, size }));
  if (window.openTool) window.openTool('#labels');
  else location.hash = '#labels';
};
