# Label Planner

Open **Labels** in the MakerWorkbox dashboard. You can design Cullenect snap labels for Gridfinity bins and compatible Harbor Freight Storehouse bins. To run the suite locally, follow the [setup instructions](../../README.md#run-locally).

## Match a label to a bin

1. In either [bin designer](../generators/README.md), choose **Snap labels** and select **Make matching label**. The planner fills in the system and socket width. Multiple sockets open in Quick edit.
2. To start from Labels instead, select **+ New label** and match the socket using the table below. A 1 U label is 36 × 11 mm.
3. Enter the text and choose an optional icon. Check the preview for overlap and missing characters. Set the quantity and select **Add label**.

| Bin socket | Bin system | Underside grooves |
| --- | --- | --- |
| Gridfinity Cullenect V2 | Gridfinity | Optional at 1U |
| Legacy Gridfinity V1, 1U | Gridfinity | On |
| Storehouse snap label | Harbor Freight | Optional at 1U |

For a batch, select **More > Paste labels**. Enter one label per line. Separate the two text fields with a tab or a vertical bar, such as `M3 | 12 mm`. The planner skips blank lines and lines starting with `#`.

## Edit the library

Choose **Quick edit & defaults** to change several rows together. Defaults apply to new labels and cells that follow the current default. Highlighted cells keep their own settings. Select the reset arrow to use the library default again. Select **Save changes** to commit the edits.

In the list, drag the dots at the start of a row or focus the handle and press the Up or Down arrow key. **Single** previews the selected design. **All** shows every label and copy on the bed. The checked subset has its own preview.

Gridfinity widths step by 1U. HF widths step by 0.1U (4.2 mm). A saved custom width is preserved. The 1U underside grooves are enabled on new designs by default. Use **Font for both lines** or expand the text options to choose fonts independently.

## Print a label or plate

Select **More > Download all labels** or **More > Open all in slicer** to use the entire library, including quantities, regardless of filters or checkboxes. The project must fit one plate. For larger jobs, check a subset and export each plate separately.

Select a row to preview one label. Check rows to include them on a plate. **All** beside the search field selects only the visible rows. Use **Download plate 3MF** in the header to export the checked labels. Set the bed dimensions and gap, then select **Preview checked labels** to check quantities and placement.

- **Flush multicolor 3MF** — Enable **Bambu AMS**. Slot 1 holds the white body. Slots 2–4 hold up to three marking colors. The finished face prints against the bed with 0.4 mm inlays. The planner reserves 30 mm in front and 40 mm behind AMS labels. Select your printer in the slicer. Check the printable area, filament mapping and prime tower position before slicing. The file omits machine and process presets.
- **Single-material STL** — Turn off **Bambu AMS** and save a raised or recessed surface. Select **More > Download label STL**. Flush inlays require 3MF.
- **Fit test** — Open **More > Socket models** and choose a socket and width. Print one test piece before making a batch.

The AMS option overrides saved surface styles for 3MF export. With AMS off, keep flush and non-flush designs on separate plates. Use [Open in slicer](../generators/README.md#open-a-3mf-in-a-desktop-slicer) for a temporary transfer.

## Move your library

Labels and bed settings stay in the current browser profile on this site. Select **More > Back up library** before changing browsers, switching sites or clearing site data. **More > Restore library** replaces the current labels with the contents of a JSON backup. Bed settings stay separate.

## Build and test

Run these commands from the repository root after setup. Stop the local server first and install Chromium as described in [Verify changes](../../README.md#verify-changes).

```powershell
npm run build
npm run test:labels
```

The [browser worker](app/engine/render.js) uses OpenSCAD WASM and ZIP utilities from `/bins/lib/`. Build the suite so those files are available. The [font build](app/engine-build.mjs) converts the bundled Latin fonts to TrueType. The renderer uses the nearest available weight. The build copies the [Cullenect model](scad/Cullenect.scad) and [upstream license](scad/LICENSE.upstream) into the browser bundle.

## Credits

The planner builds on [Cullenect Label Planner](https://github.com/dwfinkelstein/cullenect-label-planner) by Dave Finkelstein. [Cullenect Labels](https://github.com/CullenJWebb/Cullenect-Labels) by Cullen J Webb supplies the label and socket geometry. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for attribution and revision details.
