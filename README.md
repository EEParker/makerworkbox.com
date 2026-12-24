# MakerWorkbox

Build and run the private Workshop suite from this checkout. The dashboard opens GridClick, Gridfinity bins, HF-compatible bins, Label Planner, Cut Optimizer and Credits. It keeps each tool open while you switch between them.

## Run locally

Install Node.js 24.2 or later with npm and Rust with Cargo. Run these commands from the repository root in PowerShell.

```powershell
rustup target add wasm32-unknown-unknown
npm run setup
npm run build
npm run check
```

For local development, put `WORKSHOP_PASSWORD` in the ignored `.dev.vars` file in the repository root. Choose a random printable ASCII value of at least 20 characters. Run `npm start`, open [Workshop](http://127.0.0.1:8954/) and sign in as `maker`. Cloudflare authentication is separate from this password.

Models and ordinary downloads stay in your browser. The label library and bed settings belong to this browser profile and origin. Use **Back up library** before switching devices or clearing site data. Use **Restore library** to replace the local library with a backup. Selecting **Prepare slicer links** uploads a single project for five minutes. Anyone with the exact link can download it during that time.

## Verify changes

```powershell
npm test
npm run check
npm -C apps/generators exec -- playwright install chromium
npm run test:browser
```

Stop the local server before browser tests. The browser suite starts its own server on port 8954 with isolated browser storage and a generated local test password. Set FULL_DRAWER to 1 to include the long stack export test. Set CHROMIUM_PATH to use an existing browser.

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

See the [private deployment plan](docs/plans/cloudflare.md). Keep the Worker in front of the static files to enforce access control.

## Licenses and source

Copyright © 2026 EEParker for MakerWorkbox contributions. Third-party components retain their original terms.

| Scope | License |
| --- | --- |
| Dashboard, Cut Optimizer, generator application, Rust planner, Worker, tools and other original files | [GPL-3.0-or-later](LICENSE) |
| Label Planner, including MakerWorkbox changes | [MIT](apps/labels/LICENSE) · [Notices](apps/labels/NOTICE) |
| Cullenect model | [MIT](apps/labels/scad/LICENSE.upstream) |
| Gridfinity Extended cup | [GPL-3.0](apps/generators/vendor/Gridfinity-LICENSE.txt) with [LGPL routines](apps/generators/notices/NOTICE.txt) |
| GridFlock and Gridfinity Rebuilt sources | [GridFlock MIT option](apps/generators/vendor/gridclick/LICENSE) and [Rebuilt MIT](apps/generators/vendor/gridclick/gridfinity-rebuilt-openscad/LICENSE) · [Threads and other notices](apps/generators/notices/NOTICE.txt) |

### OpenSCAD engine

Setup downloads the unchanged OpenSCAD JavaScript and WASM files from [SCADLite](https://github.com/myoung8223/scadlite/tree/6b2cb7851136398dec8bcce1bfdf5418c35e64c7/libs). The [installer](apps/generators/tools/engine.mjs) verifies both hashes. Git and the generator source ZIP exclude these generated files. The browser loads them from the same site. The SCADLite editor is excluded. Its [GPL v2 license](apps/generators/vendor/scadlite/LICENSE) remains separate from MakerWorkbox.

See the [OpenSCAD grant](https://github.com/openscad/openscad/blob/d30e3e078b3ef011ad0fefbeacf6d95e52a322a9/src/openscad.cc), [CGAL exception](apps/generators/notices/OpenSCAD-COPYING.txt), [engine revisions](apps/generators/tools/source-pins.json) and [build script](https://github.com/openscad/openscad/blob/d30e3e078b3ef011ad0fefbeacf6d95e52a322a9/scripts/wasm-base-docker-run.sh). The engine reports OpenSCAD d30e3e07 and Emscripten 4.0.10. Upstream does not document the exact flags for this binary. Before redistributing a public binary build, verify the corresponding sources and build scripts or build the engine from source. For private hosting, run `pwsh -File apps/generators/tools/sources.ps1` before building to serve the pinned sources through **Credits**.
