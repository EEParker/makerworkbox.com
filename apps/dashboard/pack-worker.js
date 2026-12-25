import { pack, lidProject } from './pack.js';
import { customBed } from './gridclick/bed.js';
import { strToU8, strFromU8, unzipSync, zipSync } from './bins/lib/fflate.js';

async function separateFiles(jobs, progress) {
  // Each project retains its own bed and material settings. Include the copy count
  // in each name so the ZIP remains useful when plate packing isn't possible.
  const files = {},
    list = [
      'Maker Workbox',
      'Print each file the number of times shown. Check the printer and filament settings in your slicer.',
      '',
    ];
  const total = jobs.reduce((n, j) => n + j.blob.size, 0);
  if (total > 200 * 1024 * 1024) throw Error('Use smaller batches for separate downloads over 200 MB.');
  for (const [i, job] of jobs.entries()) {
    progress({ step: i, text: 'Adding ' + job.name });
    const stem = Array.from(
      String(job.name)
        .normalize('NFC')
        .replaceAll('×', 'x')
        .replaceAll('°', ' deg')
        .replace(/[^\p{L}\p{N} ._+()-]/gu, ' ')
        .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, 58)
      .join('');
    const name = String(i + 1).padStart(3, '0') + ' - ' + job.qty + 'x ' + (stem || 'Model') + '.3mf';
    let bytes = new Uint8Array(await job.blob.arrayBuffer());
    list.push(name);
    if (job.pauseLayer) {
      const layer = job.pauseAfter ?? Number(job.name.match(/Pause after layer (\d+)/)?.[1]);
      if (!Number.isInteger(layer) || layer < 1)
        throw Error('Regenerate this lid to restore the acrylic pause.');
      const printer = job.printer ? JSON.parse(job.printer) : null;
      bytes = await lidProject(bytes, job.pauseLayer, layer, printer);
      list.push(
        '  Check the pause after layer ' +
          layer +
          ' at ' +
          job.pauseLayer +
          ' mm layer height before printing.',
      );
    }
    // Keep older saved meshes intact. Early planner projects always used a 256 mm profile.
    if (job.generated !== 2 && job.settings?.paint && job.settings.paint !== 'plain' && job.printer) {
      const printer = JSON.parse(job.printer);
      if (printer) {
        const entries = unzipSync(bytes);
        const path = 'Metadata/project_settings.config';
        if (entries[path]) {
          const profile = JSON.parse(strFromU8(entries[path]));
          Object.assign(profile, customBed(printer.width, printer.depth, printer));
          entries[path] = strToU8(JSON.stringify(profile));
          const mesh = '3D/3dmodel.model';
          entries[mesh] = strToU8(
            strFromU8(entries[mesh]).replace(
              /(<item [^>]*transform="1 0 0 0 1 0 0 0 1 )[^"]+"/,
              (_, prefix) => prefix + printer.width / 2 + ' ' + printer.depth / 2 + ' 0"',
            ),
          );
          bytes = zipSync(entries, { level: 3 });
        }
      }
    }
    files[name] = bytes;
  }
  files['Parts.txt'] = strToU8(list.join('\r\n'));
  progress({ step: jobs.length, text: 'Creating ZIP…' });
  return { blob: new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }) };
}

self.onmessage = async ({ data }) => {
  try {
    const progress = (update) => postMessage(update);
    postMessage(data.separate ? await separateFiles(data.jobs, progress) : await pack(data, progress));
  } catch (e) {
    postMessage({ error: e.message });
  }
};
