import type { Project } from './engine.ts';

export const materialKey = (name: string) => name.trim().toLowerCase();
const palette = ['#38705e', '#436d83', '#965b3e', '#75618d', '#887135', '#397a80'];
export function materialColor(project: Project, material: string): string {
  const key = materialKey(material);
  const saved = Object.entries(project.materialColors ?? {}).find(([name]) => materialKey(name) === key)?.[1];
  const materials = [...new Set([...project.stock, ...project.parts].map(row => materialKey(row.material)))];
  return saved ?? palette[Math.max(0, materials.indexOf(key)) % palette.length];
}
export function colorInk(hex: string): string {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  return luminance > .179 ? '#000000' : '#ffffff';
}
