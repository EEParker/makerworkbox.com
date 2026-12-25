# SCAD editor in the suite

The editor runs in the browser as part of Maker Workbox.

## Goal

Makers write and edit OpenSCAD models in the suite, start from the models that its generators make, and print the result with the rest of the queue.

## What it does

| Part | Behavior |
| --- | --- |
| **SCAD** tab | Opens [makerworkbox-scad](../../apps/cad/README.md) at `/cad/`. Projects stay in this browser |
| **Edit in SCAD** in both bin designers, Cases and Baseplates | Opens the current design as a project |
| **More > Edit label in SCAD** in Labels | Opens the selected label with its fonts |
| **Export > Add to print queue** in the editor | Adds the model to the queue as one part in one color |
| Color theme | The editor follows the dashboard |

A design becomes two files. The library is the generator's model without its last call. The main file includes it, sets the chosen settings, and has that call. So the settings show as parameters, and tools such as drawing on a face can change the main file.

Templates opens a separate designer with the original settings. The menu keeps the last ten imports in memory for this session. Each import creates a new project. Manual code and parameter changes stay in the editor and do not change the original design.

## One engine for all tools

The generators and Labels use the engine of the editor in place of OpenSCAD's build from SCADLite. So a design looks the same in the editor, and no file comes from jsDelivr. Measured in Node 24 on one PC on 2026-12-24, old to new:

| Model | Time | Size and volume |
| --- | ---: | --- |
| Gridfinity bin 2 × 1 × 4 | 506 → 209 ms | Same |
| 3 × 3 with dividers, scoop, magnets, screws | 588 → 264 ms | Same |
| 7 × 7 × 20 with 49 compartments | 972 → 592 ms | Same |
| HF bin 1 × 1 | 51 → 12 ms | Same |
| HF bin 4 × 2 with scoops | 656 → 393 ms | Same |

"Same" is less than 0.0001 % of the volume and 0.00001 mm.

## Decisions

- The editor is a frame like the other tools. [cad.js](../../apps/dashboard/cad.js) is the only code that talks to it, with messages of the same origin.
- The queue gets an STL from the editor and packs it with the bin designers' 3MF writer, because the packer expects a mesh without materials.
- `apps/cad` holds build output of another repository, with the source it was built from. The site has to offer that source under the AGPL.

## Accepted when

- [x] The size of a bin in the editor is the one that the designer shows, for both designers.
- [x] A baseplate and a label open without warnings.
- [x] A model from the editor goes through the queue into a multi-plate 3MF.
- [x] The other tools' browser tests still pass.
- [ ] A bin that was changed in the editor is sliced and printed.
