# Maker Workbox release plan

Keep model data local. Use the current shared printer, SCAD engine, queue and dashboard. Test each workflow on the built site before rollout.

| Feature | Implementation and acceptance |
| --- | --- |
| Lid styles | Match smooth and stacking lids to their side clips. Offer clear acrylic with either style. Isolate window lids on the correct print layer height. |
| Case interiors | Open a matching Gridfinity layout, keep compatible edits, confirm before replacing a layout, and return to the case. Preview the bins and queue the case, hardware, bins and matching labels together. |
| Print checks | Inspect finished meshes for bed and height limits, unsupported slopes and thin features. Explain that warnings are estimates. Test known shapes. |
| Assembly | Adjust the hinge angle, hide components and separate the lid for inspection. Keep these views out of printable parts. |
| Estimates | Use mesh volume and adjustable material, infill, price and flow assumptions. Display grams, cost and time with units and limits. |
| Presets | Store named generator configurations locally. Apply or delete them independently of projects. |
| Case inserts | Import local STL and SVG profiles, size a pocket with clearance and depth, preview and export a fitted insert. Validate dimensions and preserve a solid floor. |
| Drawings | Generate dimensioned orthographic views from model data. Offer millimeter SVG and DXF plus printable PDF output. Verify dimensions. |
| History | Undo and redo generator edits without intercepting native typing. Preserve restored settings and discard obsolete redo branches. |
| Performance | Display measured generation, processing and export times when available. Reset stale readings after edits. |
| Generator SDK | Define parameter controls and SCAD templates with a reusable interface for rendering, preview and downloads. Ship a working example. |
| Offline | Offer an installable site and explicit offline asset download. Verify offline reload, update handling, and exclusion of private transfer URLs. |

Release gates include Claude plan and implementation reviews, local geometry and browser checks, Cloudflare deployment, production smoke checks, and a GitHub push. No changes to the standalone SCAD project are required.
