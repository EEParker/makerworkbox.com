import upstream from '../apps/cad/source/app/vite.config.ts';
import { fileURLToPath } from 'node:url';

// Add a site-only menu to the editor's own compass. Keep the submodule and desktop build untouched.
const menu = fileURLToPath(new URL('../apps/generators/src/view-menu.js', import.meta.url)).replaceAll(
  '\\',
  '/',
);
const hook = `
  useEffect(() => {
    const orbit = viewport.orbit;
    return viewMenu(root.current.parentElement, () => {
      const {orthographic,edges,wireframe}=useApp.getState().settings;
      const iso=Math.abs(orbit.rotation.x - 54.735610317)<.00001 && orbit.rotation.z===45;
      return [orthographic?(iso?'Isometric':'Orthographic'):'Perspective',
        wireframe?'Wireframe':edges?'Shaded with outlines':'Shaded'];
    }, name=>{
      if(name==='Isometric'){
        changeSettings({orthographic:true});
        orbit.rotation.set(54.735610317,0,45);
        viewport.redraw();
      } else if(name==='Perspective'||name==='Orthographic')changeSettings({orthographic:name==='Orthographic'});
      else changeSettings({wireframe:name==='Wireframe',edges:name==='Shaded with outlines'});
    });
  },[viewport]);
`;
export default (env) => {
  const config = upstream(env);
  config.plugins.unshift({
    name: 'workbox-camera-menu',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'workbox-view-menu') return menu;
    },
    transform(source, id) {
      if (!id.replaceAll('\\', '/').endsWith('/ui/model-pane.tsx')) return;
      const marker = 'const root = useRef<SVGSVGElement>(null);';
      if (source.split(marker).length !== 2)
        throw Error('Review the SCAD compass integration for this revision.');
      return 'import {viewMenu} from "workbox-view-menu";\n' + source.replace(marker, marker + hook);
    },
  });
  return config;
};
