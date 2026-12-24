# Gridfinity baseplates and bins

Open **Baseplates**, **Gridfinity bins** or **Bins for Harbor Freight organizers** in the MakerWorkbox dashboard. Follow the [suite setup instructions](../../README.md#run-locally) to run the tools locally.

In Gridfinity bins, select the opposite corner in the footprint grid to choose a size from 1 × 1 through 7 × 7. Use the height control separately.

Both bin designers run OpenSCAD WASM in a browser worker. GridClick uses Rust WASM and Manifold for lightweight baseplates. You can switch tools without losing the current preview. To bookmark a design, configure it on the standalone [baseplate](https://makerworkbox.com/gridclick/), [Gridfinity](https://makerworkbox.com/bins/) or [HF](https://makerworkbox.com/bins/storehouse.html) page.

## Print a case

Open [Cases](https://makerworkbox.com/#cases). The rugged preset has a 6 × 5 grid, a 4 U base, a 2 U lid, a wedge seal, two clip latches and six M3 × 30 mm screws. Adjust the footprint in 42 mm cells and heights in 7 mm units.

Choose clip or draw latches. Use **Resize to fit handle** to increase the base height and width as needed. Side stacking clips connect matching cases independently of the exterior stacking plates. Enable clips on both cases. The set includes the clips and lists the screw quantities. Enable the slide-in label holder and enter text, or leave it empty for a blank nameplate.

Choose **Clear acrylic lid** for one continuous laser-cut sheet. The default is 1/16 inch (1.5875 mm). Measure the sheet and enter its actual thickness. Download the SVG in millimeters at 100% scale. Apply kerf compensation in the laser software.

Use a fixed layer height including the first layer. In the slicer, add a pause at the indicated height before the first retaining layer. The files do not include an automatic pause. Check the preview for supports inside the pocket. Insert the sheet flat and verify nozzle clearance before resuming. The optional grid starts the second direction one layer later. Use a solid lid for external stacking plates.

Select a part to preview it, download STL or 3MF, or open it in a slicer. The open and closed assemblies are for inspection. **Download set** saves a ZIP with one 3MF per unique part, copy counts, hardware and a design link. **Queue set** adds the required quantities for a multi-plate project. Check the outside dimensions against your printer and use the same stacking setting for both halves.

## Choose bin colors

Under **Filament colors**, choose a single color, the stacking lip or rim, the area above the label shelf, or a top band of a specific height. Choose body and accent colors. Use 3MF to keep the separate parts and assign matching filaments in your slicer. The slicer rounds the color change to a printable layer. STL exports only the shape.

## Open a 3MF in a desktop slicer

1. Generate the bin or build the baseplate project.
2. Select **Open in slicer**. Choose **Prepare slicer links** to upload one project to the Cloudflare Worker. Anyone with the link can download it for five minutes without signing in.
3. Select OrcaSlicer, Bambu Studio or Creality Print. Allow the browser to open the installed app. Check the printer, plate and filament settings.

Use **Download 3MF** for PrusaSlicer or Cura, or if a link fails. Open the file as a project to retain compatible slicer settings. [PrusaSlicer restricts remote downloads](https://github.com/prusa3d/PrusaSlicer/blob/master/src/slic3r/GUI/Downloader.cpp) to specific hosts.

## Design a stackable baseplate

GridClick runs locally in your browser. Rust plans the splits, builds procedural seats on a 42 mm grid and builds the chamfer envelope. Manifold cuts the joints and slices the peel from each finished body. All lightweight plate options work without OpenSCAD. Separately printed borders 3 mm or thinner use straight seams to keep the strip intact.

To compare geometry, open **Advanced diagnostics** and select **OpenSCAD WASM**. The dedicated generator never switches engines after an error.

1. Open **Baseplates**. Enter the finished drawer dimensions and choose a printer. Use **Lightweight · 4 mm** for stacked printing.
2. Set **Copies per stack** to 1 for a single plate or 2–8 for a stack. The preview updates automatically. Select different body and peel materials. For one copy the export omits the peel. Select a layer height that divides 4 mm evenly.
3. Choose **All segments** for a single project with one build plate per split, or choose a segment to reprint. The preview refreshes when you change a setting. Choose **Solid**, **Partial cells** or **Half cells** to fill the space outside the grid. The examples show the same 31 mm border. The progress bar tracks completed meshes and build plates. Large drawers can take over a minute. Cancel before changing designs if necessary.
4. Choose **Build 3MF project**, then **Download 3MF**. Open the file as a project in OrcaSlicer or Bambu Studio. Check printer, filament slots and plate clearances before slicing. Test the one-cell coupon before a full print.

The browser handles rendering and file assembly. The download exists in this tab until you change settings or leave the page. Save a standalone URL to restore settings.

## Design a Storehouse replacement bin

Open **Bins for Harbor Freight organizers**. Measure from the case floor to the lid and select the closest body height. All models have a flat base without feet. Check one fit before printing a batch.

| Case | Body height | Width × depth pitch | Draft |
|---|---:|---:|---:|
| 93928 medium, old | 46.25 mm | 40.6 × 55.5 mm | 0.434° |
| 93928 medium, new | 49.25 mm | 40.6 × 55.5 mm | 0.407° |
| 93927 large, both | 94 mm | 40 × 55 mm | 1° |

The medium presets use measured heights. Both large revisions share a 94 mm body based on measurements of 94.1 and 94.4 mm. See the [case profiles](src/storehouse.js) for pitch and draft values. A 1 × 1 medium bin measures 39.5 × 55 mm at the rim and 36.5 × 52 mm at the bottom face. The medium case allows 1.1 mm across the width and 0.5 mm in depth between rims. Large bins use 1.7 mm in both directions. The default 0.8 mm outer rim increases the top edge from 1.2 to 2 mm. The body sits 0.8 mm inside the rim on each side. The inner wall stays smooth to the top. Changing height preserves the outside rim dimensions.

Select the opposite corner in the 10 × 4 footprint grid or enter width and depth directly. Depths over four rows are custom sizes. Check the opening, handle recess and print bed before printing.

Enter divider counts from zero to nine in each direction. For screws and nuts, set **Across width** to 1, **Along length** to 0 and keep **One shared label**. Choose a front scoop radius to round the front of every compartment. A 1.35 mm chamfer joins the floor to the remaining walls and dividers.

The label shelf sits 1.5 mm below the bin rim to clear the lid dividers. Pocket depths are measured from the shelf.

Under **Shelf width and position**, choose **Left**, **Center**, or **Right** to position a short shelf in each label area. For adhesive labels, set **Cut length (mm)** or leave it blank for up to 30 mm. **Full width** extends the shelf across the bin and uses the available width for adhesive labels. Snap sockets keep the selected label width.

- **Adhesive labels** recess tape by 0.5 mm. Select a tape width or enter a custom size. Allow 0.4 mm total clearance across the tape.
- **Snap labels** use Cullenect V2. Choose **Harbor Freight** in [Label Planner](../labels/README.md) and match the displayed U width. The 1.5 mm pocket accommodates the label and raised text.
- **None** removes the shelf. With labels enabled, select a shared label or separate pockets per row, column or compartment. Shelves rise from a wall or divider at 45° to 60° from the print bed. A steeper angle consumes more vertical space.

Bookmark the standalone URL to keep settings. Test the lid, scoop and label fit on one print.

## Design a Gridfinity bin

1. Set the width and depth in 42 mm grid units and height in 7 mm units. The stacking lip adds height. Check the measured mesh dimensions above the preview.
2. Set the compartment counts and base options. A finger scoop goes on the wall opposite the socket.
3. Use a height of at least 3U for labels. Choose **Snap labels** for Cullenect V2. Select Gridfinity in Label Planner, match the width. For **Adhesive labels**, select a tape width or enter a custom size.
   **Fill** spans the wall with a shelf and centers the selected socket. The default socket takes a 1U label. Choose **Left**, **Center**, or **Right** for a shelf that matches the label span.
4. Drag to orbit or choose a fixed view. Download the current mesh as STL or a single-object 3MF. The 3MF has no printer profile or slicer settings.
5. Bookmark the standalone designer URL to keep settings. In Workshop, switching tabs keeps the current bin open until you reload the page.

### Adjust the stacking fit

Choose **Standard**, **Reduced**, **Double reduced**, or **Minimum** for a stacking lip. Choose **None** for a bin that won't support stacking.

The stacking lip is continuous by default. Open **Stacking fit** to add anti-slide notches between cells, select clip slots, or reduce the inner lip. Side relief applies only below the selected width or depth. For example, set the width threshold to 2 U to relieve bins that are 1 U wide. To lower the lip between corners, set the remaining height and the length to keep at each end of each 42 mm cell. The upstream nonblocking option only affects fractional cells. The designer uses whole cells.

## Inspect performance

Expand the timing summary below **Build 3MF project**. The slowest steps appear first. Select **Download performance JSON** to save up to 12 recent runs from this tab. The report includes drawer settings. Keep it private when the dimensions are sensitive.

The browser emits a `gridclick:complete` performance mark after each successful job. Read its `detail` with a PerformanceObserver or `performance.getEntriesByName('gridclick:complete').at(-1).detail`. Durations are milliseconds. The step list includes zero-based segment IDs, cache hits, and mesh, XML and compression timings. The total includes worker startup and preview display. Packaging and generation totals summarize steps, so don't add those totals to the step list. A cached export reuses preview meshes. Reload for a cold geometry run.

From the repository root, run `npm -C apps/generators run benchmark` for the default 575.5 × 364.5 mm drawer, five copies per stack. Each engine runs in a fresh Node process. The comparison checks bounds, signed volumes and sampled exterior surfaces at the joints. It saves the JSON and 3MF files in `apps/generators/artifacts/`. Generation includes planning and runtime initialization. Packaging includes the 3MF writer through Blob creation. Neither includes display or disk writes. Peak RSS is the process high-water mark through packaging.

## Build and test

Run the following from the repository root after [setup](../../README.md#run-locally). Stop the local server before running Playwright.

```powershell
npm test
npm -C apps/generators exec -- playwright install chromium
npm run test:browser
npm run check
```

The root build combines the generators, [Label Planner](../labels/README.md), [Cut Optimizer](../cut-optimizer/README.md) and dashboard. GridClick and Label Planner load shared files from `/bins/lib/`. Keep these paths together behind the [Worker](../../docs/plans/cloudflare.md).

To include local copies of the pinned engine sources, run `pwsh -File apps/generators/tools/sources.ps1` before rebuilding. Check the downloads in `dist/bins/sources/`. The generator test suite checks the source archive and license notices.

## GridClick source and comparisons

The GridClick customizer and SCAD integration build on GridClick revision `acb58af99acc90cd6a7c88718ed5a11b47b468da`. The model archive includes the GridFlock and Gridfinity Rebuilt licenses. The plate opening uses four stations in rust/src/lib.rs and scad/seat.scad. Check the fit with a small coupon. The build creates calibration files from scratch. No original MakerWorld mesh or vendor printer profile is bundled.

From `apps/generators`, run `python tools/gridclick-reference.py PATH_TO_BASE_PLATE_GENERATOR` only to refresh validation ranges from a trusted checkout. The tests check both engines against the procedural volumes. Printer project settings refer to installed material presets. Check the printer, material and purge settings before slicing. The browser applies per-job layer and tower values. The exporter sets automatic raft expansion to zero for disabled rafts to accommodate Orca.

From `apps/generators`, run `node tools/full-stack.mjs` after the build to generate the five-copy project using optimized OpenSCAD. To test the dedicated generator, set `$env:FULL_DRAWER = "1"` before running the root browser tests. Both write to `apps/generators/artifacts/`.

## Select a generator

Review the benchmark results in `apps/generators/artifacts/routing.json`. Choose a dedicated generator when the representative SCADLite workload takes over 10 seconds through 3MF assembly. Otherwise use SCADLite. This is a release decision per model family. The browser runs one engine per job. GridClick defaults to dedicated generation for lightweight plates.

From `apps/generators`, run `node tools/scadlite.mjs` for cold bin timings alone. Inspect browser results using `performance.getEntriesByName('bins:complete').at(-1).detail`. Network and display times vary by device.

The [engine installer](tools/engine.mjs) checks the JavaScript glue and WASM against SHA-256 digests. To update the engine, verify the upstream license, review the [source revisions](tools/source-pins.json), update both digests and change the runtime cache path. Run setup with an empty artifacts/engine directory.

## Model and runtime

- [Gridfinity Extended basic cup](https://github.com/ostat/gridfinity_extended_openscad/blob/94d5a3e2d39e0b90894c042a255fc487cfcc9197/combined/gridfinity_basic_cup.scad) by ostat, GPL v3. Keep vendor/bin.scad byte-identical. Review model changes and update the pinned blob ID in build.mjs together.
- [Cullenect label geometry](https://github.com/CullenJWebb/Cullenect-Labels) by Cullen J Webb. Socket placement uses the upstream cup parameters.
- The SCADLite OpenSCAD build runs Manifold in a module worker. Reuse the loaded module and create a fresh OpenSCAD instance per render. Cancel stale work when parameters change.
- Three.js displays the exported binary STL. The 3MF writer indexes the same vertices and packages them with fflate. Dependency notices ship under /bins/lib/.
