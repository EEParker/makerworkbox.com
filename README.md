# Maker Workbox

[Maker Workbox SCAD](https://github.com/EEParker/makerworkbox-scad) · [Sponsor EEParker](https://github.com/sponsors/EEParker)

Open [Maker Workbox](https://makerworkbox.com/) or run the suite locally. The dashboard opens the Planner, GridClick, Gridfinity bins, HF-compatible bins, Cases, Label Planner, Cut Optimizer, the SCAD editor and About. It keeps each tool open while you switch between them.

## Plan a project

1. Open **Projects > Printers** to save a printer, bed size, build height, nozzle, layer height, multicolor preference and slicer.
2. Open [Planner](https://makerworkbox.com/#planner). Enter drawer dimensions or select an HF case. The 10 × 4 case has two 2 × 2 sections beside the handle. The planner rotates these sections 90° and shows bin sizes in print orientation.
3. Drag across empty cells to draw a bin with a mouse or finger. Drag the bin to move it or use the arrow keys. Drag the selected bin’s lower right corner to resize it.
4. Set labels, scoops and colors under **All bins**. To customize one bin, select **Edit bin**, adjust its settings and select **Return to layout**. Select **Use defaults** to remove overrides. **Make labels** sends named snap sockets to the label library.
5. Select **Queue bins**. Add finished baseplates with **+ Queue** and checked label plates with **More > Add plate to queue**. Build the multi-plate 3MF and verify printer, filament slots, exclusion zones and tower placement in the slicer.

The queue rotates and packs bins on up to 36 plates. Baseplate segments and label plates keep their original arrangements. The active queue survives reloads in this browser. **Save project** captures a separate copy with the layout and generator settings. Save again to update it. Rebuild the combined 3MF after reopening. Queues stay local and are excluded from links and JSON backups. **Copy link** includes the project name, layout text and design settings. **Back up workbox** also includes the label library, cut projects and printer and saw profiles.

## Edit a model in SCAD

Use **SCAD > Examples** to open a built-in model. Edit it with **Parameters** or change its code.

Open **SCAD > Templates** to start with a generator or reopen recent settings from this session. Select **Open copy in SCAD** to create a separate project. Use **Return to SCAD** and **Resume draft** to switch without losing your edits. Changes to the code and parameters stay in the editor.

1. Select **Edit in SCAD** in a bin designer, Baseplates, or a printable part in Cases, or **More > Edit label in SCAD** in Labels. For a new model, open **SCAD**.
2. Change the parameters, the code, or the model in the 3D view.
3. Select **Export > Add to print queue**, or export a file.

The editor keeps its projects in this browser. They are not part of saved projects, shared links or JSON backups. Edits do not go back to the designer.

## Run locally

On Windows, install PowerShell 7, Node.js 24.2 or later with npm, Rust with Cargo, and the [SCAD build prerequisites](apps/cad/README.md). Run these commands from the repository root in PowerShell.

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
| [apps/cad](apps/cad/README.md) | SCAD editor and engine submodule |
| [worker](worker/) | Private asset access and temporary slicer storage |
| [tools](tools/) | Assembly and integration checks |

The generators, label planner and cut optimizer have separate npm lockfiles. The root build assembles the suite in `dist/`. The suite uses the Cloudflare CLI with Wrangler as its build adapter. Neither Python nor desktop OpenSCAD is required for this build.

See [Cloudflare deployment and temporary slicer transfers](docs/plans/cloudflare.md) and [the SCAD editor](docs/plans/cad-editor.md).

## Licenses and source

Copyright © 2026 EEParker for MakerWorkbox contributions. Third-party components retain their original terms.

| Scope | License |
| --- | --- |
| Dashboard, Cut Optimizer, generator application, Rust planner, Worker, tools and other original files | [GPL-3.0-or-later](LICENSE) |
| Label Planner, including MakerWorkbox changes | [MIT](apps/labels/LICENSE) · [Notices](apps/labels/NOTICE) |
| SCAD editor | [GPL v3 build, GPL-2.0-or-later source](apps/cad/README.md) · [Libraries and fonts](https://github.com/EEParker/makerworkbox-scad/blob/2c9b4155dc1124e9584050467ec62779e86dd7e8/app/public/licenses.txt) |
| Cullenect model | [MIT](apps/labels/scad/LICENSE.upstream) |
| [Rugged cases and clear lid](apps/generators/src/cases/models/) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with [MIT Gridfinity Rebuilt libraries](apps/generators/src/cases/models/gridfinity-rebuilt-openscad/LICENSE) |
| Gridfinity Extended cup | [GPL-3.0](apps/generators/vendor/Gridfinity-LICENSE.txt) with [LGPL routines](apps/generators/notices/NOTICE.txt) |
| GridFlock and Gridfinity Rebuilt sources | [GridFlock MIT option](apps/generators/vendor/gridclick/LICENSE) and [Rebuilt MIT](apps/generators/vendor/gridclick/gridfinity-rebuilt-openscad/LICENSE) · [Threads and other notices](apps/generators/notices/NOTICE.txt) |

### OpenSCAD engine

The generators, Labels and the SCAD editor run their models in the engine of makerworkbox-scad, an independent implementation of the OpenSCAD language. [apps/cad](apps/cad/README.md) contains the pinned public submodule and update instructions. The site serves the engine itself and offers the source.
