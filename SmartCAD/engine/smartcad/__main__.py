"""
SmartCAD command line.

  python -m smartcad B1.dxf B2.dxf B3.dxf -o out/            # one file per floor, first = top
  python -m smartcad Level1.dxf@L1 Level2.dxf@L2 -o out/     # name the floors
  python -m smartcad layout.pdf@B1,B2 -o out/                # one PDF page per floor
  python -m smartcad ... --drive left --config my_layers.json --project "Mall car park"
"""
import argparse

from .config import Config
from .pipeline import run


def main():
    ap = argparse.ArgumentParser(prog="smartcad", description="Parking layout drawings to a PTV Vissim network and parking inventory")
    ap.add_argument("inputs", nargs="+", help="DXF, DWG or PDF files, optionally file@FLOOR")
    ap.add_argument("-o", "--out", default="smartcad_out")
    ap.add_argument("--config", help="JSON with layer patterns and defaults")
    ap.add_argument("--project", default="SmartCAD project")
    ap.add_argument("--drive", choices=["left", "right"])
    ap.add_argument("--floor-height", type=float)
    ap.add_argument("--units", choices=["mm", "cm", "m", "in", "ft"])
    ap.add_argument("--pdf-scale", type=float, help="metres per PDF point (default: guessed from bay sizes)")
    a = ap.parse_args()
    cfg = Config.load(a.config)
    if a.drive: cfg.drive_side = a.drive
    if a.floor_height: cfg.floor_height = a.floor_height
    if a.units: cfg.units = a.units
    if a.pdf_scale: cfg.pdf_scale = a.pdf_scale
    inputs = []
    for s in a.inputs:
        path, _, floor = s.partition("@")
        inputs.append((path, floor or None))
    run(inputs, a.out, cfg, a.project)


if __name__ == "__main__":
    main()
