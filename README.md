<img src="docs/logos/makerworkbox.svg" width="88" height="88" alt="">

# Maker Workbox

[Maker Workbox SCAD](https://github.com/MakerWorkbox/makerworkbox-scad) · [Sponsor EEParker](https://github.com/sponsors/EEParker)

Open [Maker Workbox](https://makerworkbox.com/) or run the suite locally. The dashboard opens the Planner, GridClick, Gridfinity bins, HF-compatible bins, Cases, SBC cases, Label Planner, Cut Optimizer, the SCAD editor and About. It keeps each tool open while you switch between them.

## Plan a project

1. Select **Printer settings** in the toolbar. Choose a printer by model and bed size, then check the build height, nozzle, layer height, multicolor setting, and slicer. Select **Save and use**.
2. Open [Planner](https://makerworkbox.com/#planner). Enter drawer dimensions or select an HF case. The 10 × 4 case has two 2 × 2 sections beside the handle. The planner rotates these sections 90° and shows bin sizes in print orientation.
3. Drag across empty cells to draw a bin with a mouse or finger. Drag the bin to move it or use the arrow keys. Drag the selected bin’s lower right corner to resize it.
4. Set labels, scoops and colors under **Bin defaults**. To customize one bin, select **Edit bin**, adjust its settings and select **Return to layout**. Select **Use defaults** to remove overrides. **Make labels** sends named snap sockets to the label library.
5. Select **Queue bins**. Add finished baseplates with **+ Queue** and checked label plates with **More > Add plate to queue**. Build the multi-plate 3MF and verify printer, filament slots, exclusion zones and tower placement in the slicer.

Choose **Download separate 3MFs (ZIP)** for one project per queue entry. The filenames and Parts.txt include copy counts. For a combined 3MF, expand **Build time** to see which steps took the longest.

The queue rotates and packs bins on up to 36 plates. Baseplate segments and label plates keep their original arrangements. The active queue survives reloads in this browser. **Save project** captures a separate copy with the layout and generator settings. Save again to update it. Rebuild the combined 3MF after reopening. Queues stay local and are excluded from links and JSON backups. **Copy link** includes the project name, layout text and design settings. **Back up workbox** also includes the label library, cut projects and printer and saw profiles.

## Plan a case around tools and parts

1. In **Planner**, start with a Gridfinity drawer. Leave room to arrange the bins. Select **Add tool** for each tool. Choose a slot, rectangle, oval or photo outline.
2. Enter the tool dimensions, pocket depth and clearance per side. **Finger notches** add room to lift the tool. Check the outline on paper with **1:1 fit check (PDF)**. Print at actual size and measure the 100 mm line. Overlap tiled pages at their alignment marks.
3. Select **Parts list**. Paste one name per line, set the number of copies and choose the bin size. **Fill open cells** adds unnamed bins around existing bins. Undo removes the whole batch.
4. Select **Fit grid to bins**. Keep the current arrangement or compare compact layouts. The suggestions keep the same bin orientations. Use **3D preview** to inspect the arrangement. The grid dimensions exclude case hardware and walls. Select **Layout map (SVG)** for a numbered assembly guide. Each number matches the map ID in **Download parts CSV**.
5. Select **Build a case around this grid**. Check the case footprint against your printer and make sure the tools sit low enough for the lid to close. The preview shows empty pockets. It cannot check the height of your tools.
6. In **Cases**, select **Design interior** to make changes. Use **Return to case** to inspect them. **Queue case, bins and labels** includes the planned bins and named snap labels. Tool names identify the pockets in the queue. They don't add label shelves.

Select **Reset > Clear bins** to empty a layout and keep its dimensions and bin defaults. **Restore planner defaults** starts a new Gridfinity drawer. This option is hidden for linked case interiors. You can undo either reset.

Select a bin and choose **Copy to SCAD** to edit a separate copy. Changes in the editor won't update your layout.

### Make a board enclosure

Open **SBC cases** in the toolbar or select **SCAD > Templates > Board enclosures**. Choose a Pi 4 B, Pi 5, Zero 2 W, NodeMCU ESP-32S, or WisBlock RAK19007. Check the manufacturer's board revision. Select **Add layer** for each spacer or add-on. Enter the extra height it needs above the current case. For a connector, choose a wall and measure the opening center from the outside corner and the lid seam. Include plug clearance.

The assembly shows the baseboard. Added layers extend the lid and cut openings. Measure the hardware separately to check standoffs, cable bends, and fan clearance. Select the print layout or one half for STL or 3MF. In **SBC cases**, select **Add to print queue** to include the finished parts in a print job. Save a project to keep the board, layers, and openings. Select **Copy to SCAD** to edit a separate copy.

### Trace a tool from a photo

1. Select **Add tool > Trace photo**. Use a cutting mat with known spacing or [download the US Letter grid](apps/dashboard/planner/calibration-letter.pdf). Print the grid in landscape at 100% and verify the ruler.
2. Set the tool flat on a contrasting background. Photograph it from directly above in diffuse light. Step back and zoom in. Keep all four reference points visible.
3. For a mat, enter the total width and height of a rectangle around the tool in millimeters or inches. Tap the intersections clockwise from the upper left. For the printed grid, check the centers of A, B, C and D. Drag points to correct them.
4. Select **Check scale**, then tap inside the tool. Adjust the color threshold or choose **Trace by hand** to move individual points. Use **Reset points** to start over. **Straighten tool** aligns a diagonal outline.
5. Select **Use outline**. Compare the dimensions with the actual tool before adding clearance. A photo measures the silhouette on the grid plane. Tall objects, lens distortion and shadows can change the apparent size. The pocket has a flat floor and follows one outer outline.

The photo stays in your browser. Saved layouts and shared links include the outline and its measurements.

## Design a rugged case

1. In [Cases](https://makerworkbox.com/#cases), choose a footprint and a lid style. **Stacking** and **Clear stacking** use matching bases and move the top side clip mounts 1.6 mm toward the lid face. Select **Side stacking clips** for cases at least two cells deep.
2. For either clear lid, enter the measured acrylic thickness and print layer height. Clear stacking needs a lid at least 2 U high. Download the panel SVG and cut it at actual size. Use the same layer height for the first and subsequent layers. Open the 3MF as a project in Bambu Studio or OrcaSlicer and select your printer profile. The lid 3MF and queued lid plates include a pause before the first retaining layer. Check the pause in the sliced preview, especially after changing profiles or layer heights. If it's missing or you use STL, add it manually.
3. Select **Design interior** to lay out bins. Name the bins that need snap labels, then select **Return to case**. Use **Assembly view** to check the fit. **Queue case, bins and labels** adds the printable components together. Check the layer height for fine text.
4. For a separate flat tray, select **Design case insert**. Import a closed binary STL or plain SVG. Check the profile width, clearance, floor thickness, and pocket depth. Download the insert separately. Its source file stays in this browser. Reattach the file if you move a project to another device.

## Inspect and reuse designs

In Bins, HF bins, Cases, and Baseplates, select **Presets** to save the current settings. **Undo** and **Redo** restore recent edits. Select **Inspect** on a printable part to check dimensions, sampled narrow spans, overhangs, estimates, and timings. Measurements are in millimeters. Set the material and print assumptions before comparing costs. Confirm support needs and total time in your slicer.

Choose a projection to download SVG or DXF contours. Use **Print / PDF** to save a PDF from the print dialog. These drawings can include hidden contours.

Select **Save offline** on the home page while connected. Wait for confirmation before disconnecting. Close all Workbox tabs to apply a pending update. Transfers to slicers require a connection.

## Edit a model in SCAD

Use **SCAD > Examples** to open a built-in model. Edit it with **Parameters** or change its code.

Open **SCAD > Templates** to start with a generator or reopen recent settings from this session. Select **Open copy in SCAD** to create a separate project. Use **Return to SCAD** and **Resume draft** to switch without losing your edits. Changes to the code and parameters stay in the editor.

1. Select **Edit in SCAD** in a bin designer, Baseplates, or a printable part in Cases, or **More > Edit label in SCAD** in Labels. For a new model, open **SCAD**.
2. Change the parameters, the code, or the model in the 3D view.
3. Select **Export > Add to print queue**, or export a file.

The editor keeps its projects in this browser. They are not part of saved projects, shared links or JSON backups. Edits do not go back to the designer.

### Watch an agent edit a SCAD model

1. In the [Maker Workbox SCAD desktop editor](https://github.com/MakerWorkbox/makerworkbox-scad), open the local project folder and select the main SCAD file.
2. Enable **Live**. Save your edits before the agent starts.
3. Choose **Connect an AI assistant**. Copy the command for Codex or Claude Code and run it for the same project folder.
4. Ask the agent to save changes to the open file. The editor watches that folder and refreshes the 3D view. Ask for an MCP `screenshot` to see a still image in chat.

This workflow uses a local folder. The browser editor keeps a separate project library.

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

## Generator SDK

Use the [case insert](apps/generators/src/cases/pocket.js) and its [worker](apps/generators/src/cases/pocket-worker.js) as a reference.

1. Define numeric fields as `[label, minimum, maximum, initialValue]`. Pass the fields, host element, and saved values to [controls](apps/generators/src/generator.js). Call the returned function to read current values.
2. Call `mountGenerator(workerURL, previewHost, buttons, notify)`. Set each button's `data-format` to `stl` or `3mf`. Call `reset()` on edits to cancel stale work. Call `build(input, onReady)` to render.
3. In the module worker, call [generator](apps/generators/src/generator-worker.js) with a filename stem and an async template function. Validate the input in the worker. Pass trusted SCAD and an optional map of virtual filenames to bytes to `await run(scad, files)`. Return `{mesh}` with any additional measurements. The worker packages the 3MF and reports timings.
4. Test dimensions and invalid inputs in the built application. Keep imported files out of project URLs.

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

If you modify Maker Workbox and let users interact with it over a network, offer those users free access to the corresponding source, including your changes and build scripts. Point the source links on the About page to the version you deploy.

The software license does not automatically apply to designs you create. Check the terms of models and templates you include, especially when sharing or selling prints.

| Scope | License |
| --- | --- |
| Dashboard, Cut Optimizer, generator application, Rust planner, Worker, tools and other original files | [AGPL-3.0-or-later](LICENSE) |
| Label Planner, including MakerWorkbox changes | [MIT](apps/labels/LICENSE) · [Notices](apps/labels/NOTICE) |
| SCAD editor | [AGPL-3.0-or-later](apps/cad/README.md) · [Libraries and fonts](https://github.com/MakerWorkbox/makerworkbox-scad/blob/main/app/public/licenses.txt) |
| Cullenect model | [MIT](apps/labels/scad/LICENSE.upstream) |
| [Rugged cases and clear lid](apps/generators/src/cases/models/) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with [MIT Gridfinity Rebuilt libraries](apps/generators/src/cases/models/gridfinity-rebuilt-openscad/LICENSE) |
| Gridfinity Extended cup | [GPL-3.0](apps/generators/vendor/Gridfinity-LICENSE.txt) with [LGPL routines](apps/generators/notices/NOTICE.txt) |
| GridFlock and Gridfinity Rebuilt sources | [GridFlock MIT option](apps/generators/vendor/gridclick/LICENSE) and [Rebuilt MIT](apps/generators/vendor/gridclick/gridfinity-rebuilt-openscad/LICENSE) · [Threads and other notices](apps/generators/notices/NOTICE.txt) |

### OpenSCAD engine

The generators, Labels and the SCAD editor run their models in the engine of makerworkbox-scad, an independent implementation of the OpenSCAD language. [apps/cad](apps/cad/README.md) contains the pinned public submodule and update instructions. The site serves the engine itself and offers the source.
