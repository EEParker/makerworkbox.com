import upstream from '../apps/cad/source/app/vite.config.ts';
import { fileURLToPath } from 'node:url';

// Add a site-only menu to the editor's own compass. Keep the submodule and desktop build untouched.
const menu = fileURLToPath(new URL('../apps/generators/src/view-menu.js', import.meta.url)).replaceAll(
  '\\',
  '/',
);
const hook = `
  const motion=useRef(null);
  const animate=(action)=>motion.current.run(action);
  useEffect(() => {
    const orbit = viewport.orbit;
    const rad=Math.PI/180;
    motion.current=quickTurn(root.current.closest(".model-pane"),
      ()=>[orbit.rotation.z*rad,orbit.rotation.x*rad,orbit.rotation.y,...orbit.target.toArray(),orbit.distance],
      ([z,x,y,a,b,c,d])=>{
        orbit.rotation.set(x/rad,y,z/rad); orbit.target.set(a,b,c); orbit.distance=d; viewport.redraw();
      });
    const remove=viewMenu(root.current.parentElement, () => {
      const {orthographic,edges,wireframe}=useApp.getState().settings;
      const iso=Math.abs(orbit.rotation.x - 54.735610317)<.00001 && orbit.rotation.z===45;
      return [orthographic?(iso?'Isometric':'Orthographic'):'Perspective',
        wireframe?'Wireframe':edges?'Shaded with outlines':'Shaded'];
    }, name=>{
      if(name==='Isometric'){
        changeSettings({orthographic:true});
        animate(()=>{orbit.rotation.set(54.735610317,0,45);viewport.redraw()});
      } else if(name==='Perspective'||name==='Orthographic')changeSettings({orthographic:name==='Orthographic'});
      else changeSettings({wireframe:name==='Wireframe',edges:name==='Shaded with outlines'});
    });
    return ()=>{remove();motion.current.dispose()};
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
      for (const call of [
        "viewport.look(towards[(sign < 0 ? '-' : '') + name]!)",
        'viewport.home()',
        'viewport.turnAround()',
      ]) {
        if (!source.includes(call)) throw Error('Review the SCAD view action ' + call);
        source = source.replace(call, 'animate(()=>' + call + ')');
      }
      const glyph = /<text textAnchor="middle" dominantBaseline="central" fill="#fff">\s*\{name\}\s*<\/text>/;
      const end = '<g className="end"';
      if (!glyph.test(source) || !source.includes(end)) throw Error('Review the SCAD axis artwork.');
      source = source.replace(glyph,
        '<path d={axisPaths[name]} fill="none" stroke="#fff" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />')
        .replace(end,'<circle r="2.8" fill="#9cabb6" stroke="#1a344966" strokeWidth=".7" pointerEvents="none" />'+end);
      return (
        'import {axisPaths,viewMenu,quickTurn} from "workbox-view-menu";\n' + source.replace(marker, marker + hook)
      );
    },
  });
  return config;
};
