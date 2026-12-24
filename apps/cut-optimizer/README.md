# Cut Optimizer

Open **Cut optimizer** in the MakerWorkbox dashboard to plan cuts for sheets or linear stock. The optimizer runs in a browser worker. To run the suite locally, follow the [root setup instructions](../../README.md#run-locally).

## Save and move projects

Valid edits save automatically in the current browser profile on this site. **Export project** saves a portable JSON backup with project settings. Use **Import** to load it on another device or site. Export saw profiles separately under **Tools**. Clearing site data removes local projects and profiles.

## Plan a cut

1. Enter finished part dimensions and available stock. Material names and thickness must match. Linear mode also matches stock width.
2. Set blade kerf and trim. Trim applies to all four sheet edges or both ends of linear stock. Measure the usable sheet rather than assuming oversize material.
3. For sheets, choose **CNC** or **Guillotine (edge to edge)**. For guillotine cuts, choose horizontal, vertical or mixed directions. Select **Optimize**. All strategies prioritize fitting more pieces, then consuming less stock. The **Then favor** option breaks ties using aligned parts and usable offcuts, cut count, largest remaining rectangle, or stock count.
4. Inspect the diagram and review the ordered cuts. Expand a sequence to read coordinates. Print the plan or export the project.

Grain can run along a part's length or width. A constrained part cannot use stock marked with no grain direction. Unconstrained parts can rotate. Thickness is not inferred from material names.

The sample cabinet uses nominal 4 × 8 ft sheets, 1.6 mm kerf, and zero edge trim. Confirm actual blade kerf and edge trimming before cutting. Its 19 boards use one sheet per plywood thickness. Large unused areas can become reusable offcuts.

## Compare layouts

When several layouts fit the same number of parts in the same stock area, open **Compare layouts** to review up to four alternatives. Selecting one updates the diagrams, cut sequence, print view and offcut export. The browser saves the project inputs. Select your preferred layout again after reloading.

**Then favor** controls how the optimizer breaks ties. Choose **Fewer cuts** to reduce cutting steps, **Larger offcuts** to keep a large remnant, or **Aligned parts + offcuts** to balance repeated cuts and reusable material. Setup changes estimate how often the cut axis or offset changes.

**Automatic from parts** checks whether a remnant can fit at least one compatible part, including grain and kerf. A custom width sets the offcut filter for sheet exports. **Off** includes all remaining rectangles. Linear offcuts have a 50 mm minimum length. The exported project keeps the original parts, so replace them before optimizing the next job.

## Search and limits

- Linear stock uses best-fit decreasing with kerf and end trimming.
- Sheet layouts use several part orderings, split directions, aligned groups and strip layouts. Smaller jobs can also use beam search. The search has a time limit and can miss the optimal layout.
- A project can contain up to 500 individual parts and 500 stock pieces after expanding quantities. The browser stops optimization after 20 seconds.
- Trim stock before following the sequence. The listed cuts exclude trim cuts. Coordinates start at the original stock's bottom-left corner. Kerf falls on the positive side of each cut coordinate. Exact-edge fits need no cut. A remainder smaller than the kerf is rejected.

## Files and automation

JSON is the canonical project format. All numeric dimensions are millimeters, including when `units` is `in`. `units` controls display only. Export JSON to preserve settings. CSV carries part and stock rows only.

```json
{
  "version": 1,
  "name": "Shelf",
  "mode": "sheet",
  "units": "mm",
  "settings": { "kerf": 1.6, "trim": 5, "algorithm": "auto", "objective": "offcut" },
  "parts": [{ "id": "shelf", "label": "Shelf", "material": "Birch", "thickness": 19.05, "length": 600, "width": 300, "quantity": 2, "grain": "length" }],
  "stock": [{ "id": "sheet", "label": "Plywood", "material": "Birch", "thickness": 19.05, "length": 2438.4, "width": 1219.2, "quantity": 1, "grain": "length" }]
}
```

### Project fields

| Field | Values |
| --- | --- |
| mode | `sheet`, `linear` |
| units | `mm`, `in` |
| settings.algorithm | `auto`, `guillotine`, `strip` |
| settings.objective | `material`, `cuts`, `offcut`, `alignment` |
| grain | `none`, `length`, `width` |

Row IDs must be unique within each list. Quantities are positive integers. Material matching ignores case and surrounding whitespace. Thickness matching uses a 0.00001 mm tolerance. Browser imports are limited to 2 MB.

### CSV example

```csv
kind,label,material,thickness,length,width,quantity,grain
part,Shelf,Birch,19.05,600,300,2,length
stock,Plywood,Birch,19.05,2438.4,1219.2,1,length
```

CSV dimensions are millimeters. Parts-only CSV retains existing stock. CSV inherits the current cutting mode and settings. Quote fields containing commas, quotes, or line breaks. Use JSON to transfer the complete project.

The FreeCAD bridge uses [tooling/freecad_export.py](tooling/freecad_export.py). Run it in FreeCAD through its existing MCP bridge. It writes a sibling `.cutcraft.json` file. No FreeCAD plugin installation is needed. Generic models require explicit board selection and rectangular solids. Unsupported geometry fails rather than exporting misleading bounds. See the [FreeCAD workflow](tooling/SKILL.md) for selection and export details.

## Run the optimizer from the command line

From the repository root, run the following after setup. The example reads the [cabinet project](examples/cabinet.cutcraft.json) and writes the result to the terminal.

```powershell
npm -C apps/cut-optimizer run optimize -- examples/cabinet.cutcraft.json
npm -C apps/cut-optimizer test
```

To save the result, append a second file path to the optimize command. Relative paths resolve from `apps/cut-optimizer`. The CLI and browser both use [the TypeScript engine](src/engine.ts). Results include placements, ordered cuts, offcuts, stock usage and unplaced parts.

| Exit code | Meaning |
| --- | --- |
| 0 | All parts placed |
| 1 | Input or processing error |
| 2 | Some parts remain unplaced |

## Theme, units, and saw profiles

The top-bar theme button toggles light and dark mode. The first visit follows the system theme. An explicit choice is saved in this browser. Printed plans retain the light page styling.

All dimensions are stored in millimeters. **Units** changes display only. Dimension fields accept decimals and fractions with optional `mm`, `cm`, `m`, `in`, `inch`, or `"` suffixes. For example, `23 1/2"` and `596.9 mm` represent the same length. Values without a suffix use the display unit. Commit with Enter or by leaving the field. Escape discards an edit. Invalid fields block optimization.

Open **Tools** to add, edit, use, or delete saw/blade profiles. Each stores a name and kerf in millimeters. Selecting a profile copies its kerf into the project. Editing the library does not silently modify existing projects. Export or import the tool-library JSON separately from project files. Imported profiles merge into the library, skipping exact duplicates and preserving conflicting profiles with separate IDs.

The diagram uses black cut lines, green parts, warm neutral hatched unused stock, and a bottom-left origin. White arrows show constrained grain orientation after rotation. Cut sequence numbers can be hidden without hiding cut lines.
