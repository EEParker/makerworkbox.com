// Reuse each app's import checks before replacing any browser storage.
import { validate as label } from '../labels/app/src/api.ts';
import { withDefaults } from '../labels/app/src/defaults.ts';
import { validate as cut } from '../cut-optimizer/src/engine.ts';
import { validateProfiles } from '../cut-optimizer/src/SawProfiles.tsx';

export function validateData(key, data) {
  const unique = (items) =>
    Array.isArray(items) &&
    items.every((v) => typeof v.id === 'string' && v.id) &&
    new Set(items.map((v) => v.id)).size === items.length;
  switch (key) {
    case 'makerworkbox.presets.v1':
      if(Array.isArray(data)&&data.length<=200&&data.every(p=>typeof p.name==='string'&&p.name.length<=60&&typeof p.query==='string'&&p.query.length<=5000&&(!p.query||p.query.startsWith('?'))&&['/bins/','/bins/index.html','/bins/storehouse.html','/bins/storehouse','/bins/cases/','/bins/cases/index.html','/gridclick/','/gridclick/index.html'].includes(p.tool)))return;
      break;
    case 'makerworkbox.labels.v1': {
      const rows = Array.isArray(data) ? data : data.labels;
      if (!unique(rows) || !rows.every((v) => v.text1 && v.text2 && v.fastener && label(v))) break;
      if (!Array.isArray(data)) label(withDefaults(data.defaults));
      return;
    }
    case 'makerworkbox.labels.v1.plate':
      if (
        [data.plate_x, data.plate_y, data.gap].every((x) => Number.isFinite(x) && x >= 0 && x <= 2000) &&
        data.plate_x &&
        data.plate_y
      )
        return;
      break;
    case 'makerworkbox.printers.v1':
      if (
        unique(data.profiles) &&
        data.profiles.every(window.validatePrinter) &&
        (!data.active || data.profiles.some((p) => p.id === data.active))
      )
        return;
      break;
    case 'cutcraft.projects.v1':
      if (unique(data)) {
        data.forEach((p) => cut(p.project));
        return;
      }
      break;
    case 'cutcraft.blades.v1':
      validateProfiles(data);
      return;
  }
  throw Error('Invalid backup entry for ' + key);
}
