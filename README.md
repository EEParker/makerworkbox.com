# Maker Workbox

Open [Maker Workbox](https://makerworkbox.com/) or run the suite locally. The dashboard opens the Planner, GridClick, Gridfinity bins, HF-compatible bins, Cases, Label Planner, Cut Optimizer and About. It keeps each tool open while you switch between them.

## Plan a project

1. Open **Projects > Printers** to save a printer, bed size, build height, nozzle, layer height, AMS preference and slicer.
2. Open [Planner](https://makerworkbox.com/#planner). Enter drawer dimensions or select an HF case. The 10 × 4 case has two 2 × 2 sections beside the handle. The planner rotates these sections 90° and shows bin sizes in print orientation.
3. Drag across empty cells to draw a bin with a mouse or finger. Drag the bin to move it or use the arrow keys. Drag the selected bin’s lower right corner to resize it.
4. Set labels, scoops and colors under **All bins**. To customize one bin, select **Edit bin**, adjust its settings and select **Return to layout**. Select **Use defaults** to remove overrides. **Make labels** sends named snap sockets to the label library.
5. Select **Queue bins**. Add finished baseplates with **+ Queue** and checked label plates with **More > Add plate to queue**. Build the multi-plate 3MF and verify printer, filament slots, exclusion zones and tower placement in the slicer.

The queue rotates and packs bins on up to 36 plates. Baseplate segments and label plates keep their original arrangements. The active queue survives reloads in this browser. **Save project** captures a separate copy with the layout and generator settings. Save again to update it. Rebuild the combined 3MF after reopening. Queues stay local and are excluded from links and JSON backups. **Copy link** includes the project name, layout text and design settings. **Back up workbox** also includes the label library, cut projects and printer and saw profiles.

## Run locally

Install Node.js 24.2 or later with npm and Rust with Cargo. Run these commands from the repository root in PowerShell.

```powershell
rustup target add wasm32-unknown-unknown
npm run setup
npm run build
npm run check
```

Run `npm start` and open [Workshop](http://127.0.0.1:8954/).

## Verify changes

```powershell
npm test
npm run check
npm -C apps/generators exec -- playwright install chromium
npm run test:browser
```

Stop the local server before browser tests. The browser suite starts its own server on port 8954 with isolated browser storage. Set FULL_DRAWER to 1 to include the long stack export test. Set CHROMIUM_PATH to use an existing browser.

## Source layout

| Directory | Contents |
| --- | --- |
| [apps/dashboard](apps/dashboard/) | Integrated navigation and persistent frames |
| [apps/generators](apps/generators/README.md) | GridClick, both bin designers, shared viewer, slicer links, Rust and OpenSCAD WASM |
| [apps/labels](apps/labels/README.md) | React planner, bundled fonts, Cullenect model and WASM renderer |
| [apps/cut-optimizer](apps/cut-optimizer/README.md) | React interface, optimizer worker, CLI and examples |
| [worker](worker/) | Private asset access and temporary slicer storage |
| [tools](tools/) | Assembly and integration checks |

The generators, label planner and cut optimizer have separate npm lockfiles. The root build assembles the suite in `dist/`. The suite uses the Cloudflare CLI with Wrangler as its build adapter. Neither Python nor desktop OpenSCAD is required for this build.

See [Cloudflare deployment and temporary slicer transfers](docs/plans/cloudflare.md).

## Licenses and source

Copyright © 2026 EEParker for MakerWorkbox contributions. Third-party components retain their original terms.

| Scope | License |
| --- | --- |
| Dashboard, Cut Optimizer, generator application, Rust planner, Worker, tools and other original files | [GPL-3.0-or-later](LICENSE) |
| Label Planner, including MakerWorkbox changes | [MIT](apps/labels/LICENSE) · [Notices](apps/labels/NOTICE) |
| Cullenect model | [MIT](apps/labels/scad/LICENSE.upstream) |
| [Rugged cases and clear lid](apps/generators/src/cases/models/) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with [MIT Gridfinity Rebuilt libraries](apps/generators/src/cases/models/gridfinity-rebuilt-openscad/LICENSE) |
| Gridfinity Extended cup | [GPL-3.0](apps/generators/vendor/Gridfinity-LICENSE.txt) with [LGPL routines](apps/generators/notices/NOTICE.txt) |
| GridFlock and Gridfinity Rebuilt sources | [GridFlock MIT option](apps/generators/vendor/gridclick/LICENSE) and [Rebuilt MIT](apps/generators/vendor/gridclick/gridfinity-rebuilt-openscad/LICENSE) · [Threads and other notices](apps/generators/notices/NOTICE.txt) |

### OpenSCAD engine

Setup downloads the unchanged OpenSCAD JavaScript and WASM files from [SCADLite](https://github.com/myoung8223/scadlite/tree/6b2cb7851136398dec8bcce1bfdf5418c35e64c7/libs). The [installer](apps/generators/tools/engine.mjs) verifies both hashes. Git and the generator source ZIP exclude these generated files. Local Node tests use the downloaded files. The deployed site excludes both binaries. Browsers fetch them directly from jsDelivr and verify the same hashes before execution. The SCADLite editor is excluded. Its [GPL v2 license](apps/generators/vendor/scadlite/LICENSE) remains separate from MakerWorkbox.

See the [OpenSCAD grant](https://github.com/openscad/openscad/blob/d30e3e078b3ef011ad0fefbeacf6d95e52a322a9/src/openscad.cc), [CGAL exception](apps/generators/notices/OpenSCAD-COPYING.txt), [engine revisions](apps/generators/tools/source-pins.json) and [build script](https://github.com/openscad/openscad/blob/d30e3e078b3ef011ad0fefbeacf6d95e52a322a9/scripts/wasm-base-docker-run.sh). The engine reports OpenSCAD d30e3e07 and Emscripten 4.0.10. Upstream does not document the exact flags for this binary.
