---
name: kerfpath
description: Export rectangular FreeCAD boards and optimize sheet or linear cut lists with the local kerfpath app. Use for kerfpath project imports, CAD-to-cutting workflows, or automated layout generation.
---

# kerfpath

The application is static. Use files to exchange projects. There is no HTTP API, cloud storage, or MCP server in this version. The FreeCAD MCP bridge and a browser tool can cooperate through the JSON project file.

## Export from FreeCAD

Run `freecad_export.py` in this directory through the connected FreeCAD MCP `execute_python_file` tool. It writes `<model-name>.cutcraft.json` alongside the saved model. This does not modify the CAD document.

For another destination or explicit board selection, load the script with `runpy.run_path()` and call the returned `export_cutcraft(output_path, object_names=[...])` function. Use internal object names, not labels. For a generic model, select board solids or their App::Part containers first. It does not export an entire unknown scene.

Select the boards to export explicitly. Models require rectangular solids with Length, Width, and Height properties. The smallest dimension is treated as thickness. Grain is read from the optional `CutcraftGrainAxis` string (`x`, `y`, or `z`); missing grain enables rotation and is reported in source notes. Review this assumption.

## Optimize or import

- Read [../README.md](../README.md) for the version 1 JSON fields and CSV format.
- From the application directory, run `npm run optimize -- PROJECT.json RESULT.json`. Exit 0 means all parts fit, 2 means some remain unplaced, and 1 means invalid input or execution failure.
- To view the project, use the browser's **Import cut list** action and upload the JSON file, then click **Optimize layout**. Do not inject browser storage.
- Verify quantities, measured material thickness, grain, usable stock dimensions, and blade kerf. Export the JSON project to preserve these settings outside browser storage.

The optimizer uses deterministic heuristics. Report sheet count, utilization, and unplaced pieces without claiming global optimality. Unused area includes reusable offcuts. The output records guillotine cuts in executable order after trimming; cuts are measured from the original stock bottom-left origin with kerf on the positive axis side.
