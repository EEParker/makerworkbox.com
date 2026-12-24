import { validate, type Project, type MaterialRow, type Grain } from './engine.ts';

export function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], value = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(value); value = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(value); if (row.some(v => v.trim())) rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (quoted) throw Error('CSV has an unclosed quoted field.');
  row.push(value); if (row.some(v => v.trim())) rows.push(row);
  return rows;
}
export function importProject(text: string, current: Project): Project {
  if (text.trim().startsWith('{')) return validate(JSON.parse(text));
  const rows = parseCsv(text), headers = rows.shift()?.map(v => v.trim().toLowerCase());
  const required = ['kind','label','material','thickness','length','width','quantity','grain'];
  if (!headers || required.some(h => !headers.includes(h))) throw Error(`CSV needs these headers: ${required.join(', ')}. All dimensions are mm.`);
  const project: Project = { ...structuredClone(current), name: 'Imported cut list', parts: [], stock: [] };
  rows.forEach((values, i) => {
    const get = (key: string) => values[headers.indexOf(key)]?.trim() ?? '';
    const kind = get('kind');
    if (!['part','stock'].includes(kind)) throw Error(`CSV row ${i + 2}: kind must be part or stock.`);
    const r: MaterialRow = { id:`${kind}-${i}`, label:get('label'),material:get('material'),thickness:Number(get('thickness')),length:Number(get('length')),width:Number(get('width')),quantity:Number(get('quantity')),grain:get('grain') as Grain };
    project[kind === 'part' ? 'parts' : 'stock'].push(r);
  });
  if (!project.stock.length) project.stock = structuredClone(current.stock);
  return validate(project);
}
export function exportCsv(p: Project) {
  const quote = (s: unknown) => `"${String(s).replaceAll('"', '""')}"`;
  return [['kind','label','material','thickness','length','width','quantity','grain'], ...(['parts','stock'] as const).flatMap(group => p[group].map(r => [group === 'parts' ? 'part' : 'stock',r.label,r.material,r.thickness,r.length,r.width,r.quantity,r.grain]))].map(r => r.map(quote).join(',')).join('\r\n');
}
