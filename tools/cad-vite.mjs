import upstream from '../apps/cad/source/app/vite.config.ts';
import { fileURLToPath } from 'node:url';

// Use the shared compass in the embedded editor without touching the standalone app.
const adapter = fileURLToPath(new URL('../apps/dashboard/cad-viewport.js', import.meta.url)).replaceAll(
  '\\',
  '/',
);
export default (env) => {
  const config = upstream(env);
  config.plugins.unshift({
    name: 'workbox-viewport',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'workbox-viewport') return adapter;
    },
    transform(source, id) {
      if (!id.replaceAll('\\', '/').endsWith('/ui/model-pane.tsx')) return;
      const marker = '<Compass viewport={viewport} />';
      if (source.split(marker).length !== 2)
        throw Error('Review the SCAD viewport integration for this revision.');
      return (
        `import {cadViewport} from 'workbox-viewport';
        function WorkboxCompass({viewport,host}) {
          useEffect(()=>cadViewport(host.current.parentElement,viewport,Vector3,useApp,changeSettings),[viewport,host]);
          return null;
        }
      ` + source.replace(marker, '<WorkboxCompass viewport={viewport} host={canvas} />')
      );
    },
  });
  return config;
};
