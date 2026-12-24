"""Execute in FreeCAD's Python console or through its MCP bridge; no add-on required."""
import json
from pathlib import Path
import FreeCAD as App
import FreeCADGui as Gui


def export_cutcraft(output_path, object_names=None, stock_length=2438.4,
                   stock_width=1219.2, stock_quantity=1, kerf=1.6, trim=0):
    doc = App.ActiveDocument
    if not doc:
        raise ValueError("Open a FreeCAD document first.")
    doc.recompute()
    if object_names is not None:
        selected = [doc.getObject(n) for n in object_names]
        if any(o is None for o in selected):
            raise ValueError("One or more requested FreeCAD object names do not exist.")
    else:
        selected = Gui.Selection.getSelection()
        if not selected:
            raise ValueError("Select board solids or pass object_names. Whole-scene inference is disabled to exclude hardware.")
    boards = {}
    def collect(obj):
        if obj.TypeId == "App::Part" or obj.TypeId == "App::DocumentObjectGroup":
            for child in obj.Group:
                collect(child)
        else:
            boards[obj.Name] = obj
    for obj in selected:
        collect(obj)
    parts, stock_map, notes = [], {}, []
    for name, obj in boards.items():
        if any(s in obj.State for s in ("Invalid", "Error")):
            raise ValueError("Recompute error in " + name)
        if not all(hasattr(obj, prop) for prop in ("Length", "Width", "Height", "Shape")):
            raise ValueError(name + ": expected a rectangular board with Length, Width, Height. Export an explicit cut list for other shapes.")
        dims = {"x": float(obj.Length), "y": float(obj.Width), "z": float(obj.Height)}
        if min(dims.values()) <= 0:
            raise ValueError(name + ": dimensions must be positive.")
        if not obj.Shape.isValid() or len(obj.Shape.Solids) != 1 or abs(obj.Shape.Volume - dims['x']*dims['y']*dims['z']) > max(0.01, obj.Shape.Volume*1e-7):
            raise ValueError(name + ": not an uncut rectangular board. Do not use bounding-box estimates.")
        thickness_axis = min(dims, key=dims.get)
        axes = sorted((a for a in dims if a != thickness_axis), key=lambda a: -dims[a])
        thickness, length, width = dims[thickness_axis], dims[axes[0]], dims[axes[1]]
        material = str(getattr(obj, "Material", "Plywood")) or "Plywood"
        grain_axis = str(getattr(obj, "CutcraftGrainAxis", "")).lower()
        if grain_axis and grain_axis not in axes:
            raise ValueError(name + ": CutcraftGrainAxis must name an in-plane axis (x, y, or z).")
        grain = ("length" if grain_axis == axes[0] else "width") if grain_axis else "none"
        if not grain_axis:
            notes.append(name + ": grain unspecified; free rotation enabled. Review before cutting.")
        parts.append(dict(id=name, label=obj.Label, material=material, thickness=thickness,
                          length=length, width=width, quantity=1, grain=grain))
        key = (material, thickness)
        if key not in stock_map:
            stock_map[key] = dict(id="stock-" + str(len(stock_map)+1), label="4 Ã— 8 sheet",
                                  material=material, thickness=thickness, length=stock_length,
                                  width=stock_width, quantity=stock_quantity, grain="length")
    if not parts:
        raise ValueError("No boards selected.")
    project = dict(version=1, name=doc.Label, mode="sheet", units="mm",
                   settings=dict(kerf=kerf, trim=trim, algorithm="auto", objective="offcut"),
                   parts=parts, stock=list(stock_map.values()),
                   source=dict(application="FreeCAD", document=Path(doc.FileName).name, notes=notes))
    target = Path(output_path).expanduser().resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(project, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(dict(file=str(target), boards=len(parts), materials=len(stock_map), notes=notes)))
    return project


if __name__ == "__main__":
    if not App.ActiveDocument or not App.ActiveDocument.FileName:
        raise ValueError("Save the FreeCAD model or call export_cutcraft with an explicit output path.")
    export_cutcraft(str(Path(App.ActiveDocument.FileName).with_suffix(".cutcraft.json")))
