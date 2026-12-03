"""Make a realistic three-level basement car park as DXF files (B1, B2, B3) for testing SmartCAD.

Each floor is drawn a different way on purpose, the way real drawings differ:
  B1  millimetres, stall lines (double rows drawn as one line), wheelchair blocks, EV text, entry/exit roads
  B2  metres with no units header, every bay an INSERT block, one one-way aisle
  B3  metres, stall lines per bay, reserved/VIP bays

Usage: python samples/make_sample.py [outdir] [--big N]
"""
import math
import os
import sys

import ezdxf

W_PARK0, W_PARK1 = 14.5, 115.5     # parking x extent (m)
ROWS = [  # (back_y, front_dir)  front_dir +1 = bay opens to +y
    (0.0, +1), (16.0, -1), (16.0, +1), (32.0, -1), (32.0, +1), (48.0, -1), (48.0, +1), (64.0, -1), (64.0, +1), (80.0, -1)]
DEPTH = 5.0


def row_widths(floor, ri):
    """Bay widths along a row; a few special bays on some rows."""
    widths, types = [], []
    x = W_PARK0
    k = 0
    while True:
        w, t = 2.5, "Standard"
        if ri == 0 and k < 4:
            w, t = 3.7, "Accessible"
        elif floor == "B1" and ri == 2 and 10 <= k < 16:
            t = "EV"
        elif floor == "B3" and ri == 9 and k < 8:
            t = "VIP"
        elif floor == "B3" and ri == 1 and 20 <= k < 30:
            t = "Reserved"
        if x + w > W_PARK1 + 1e-6:
            break
        widths.append(w); types.append(t)
        x += w; k += 1
    return widths, types


def build_floor(floor, out, units_mm=False, style="stripes", one_way_aisle=None, big_copies=1):
    doc = ezdxf.new("R2010")
    s = 1000.0 if units_mm else 1.0
    doc.header["$INSUNITS"] = 4 if units_mm else 0
    msp = doc.modelspace()
    for name in ("A-WALL", "S-COLUMN", "P-BAYS", "P-BAYS-RESERVED", "C-ROAD-CL", "RAMP-CL", "C-KERB", "M-ARROW", "A-TEXT", "P-SYMBOL", "A-DIM"):
        doc.layers.add(name)
    # blocks
    bay = doc.blocks.new("PARKING_BAY_2500x5000")
    bay.add_lwpolyline([(0, 0), (2.5 * s, 0), (2.5 * s, 5 * s), (0, 5 * s)], close=True)
    arr = doc.blocks.new("ARROW")
    arr.add_solid([(-1.2 * s, -0.5 * s), (-1.2 * s, 0.5 * s), (0.8 * s, 0)])
    arr.add_line((-2.5 * s, 0), (-1.2 * s, 0))
    sym = doc.blocks.new("SYM-ACCESSIBLE")
    sym.add_circle((0, 0), 0.6 * s)

    def P(x, y, dx=0.0):
        return ((x + dx) * s, y * s)

    total = 0
    for copy in range(big_copies):
        dx = copy * 140.0
        # walls and kerbs
        msp.add_lwpolyline([P(0, -1, dx), P(130, -1, dx), P(130, 81, dx), P(0, 81, dx)], close=True, dxfattribs={"layer": "A-WALL"})
        for x in (6.5, 13.5, 116.5, 123.5):
            msp.add_line(P(x, 3, dx), P(x, 77, dx), dxfattribs={"layer": "C-KERB"})
        # ring road centrelines (aisles are NOT drawn: SmartCAD derives them from the bays)
        msp.add_line(P(10, 3, dx), P(10, 77, dx), dxfattribs={"layer": "C-ROAD-CL"})
        msp.add_line(P(120, 3, dx), P(120, 77, dx), dxfattribs={"layer": "C-ROAD-CL"})
        msp.add_line(P(10, 3, dx), P(120, 3, dx), dxfattribs={"layer": "A-DIM"})  # dimension noise
        # bays
        for ri, (yb, fd) in enumerate(ROWS):
            widths, types = row_widths(floor, ri)
            yf = yb + fd * DEPTH
            x = W_PARK0
            xs = [x]
            for w, t in zip(widths, types):
                cx, cy = x + w / 2, (yb + yf) / 2
                layer = "P-BAYS-RESERVED" if t == "Reserved" else "P-BAYS"
                if style == "blocks":
                    if abs(w - 2.5) < 1e-6:
                        rot = 0 if fd > 0 else 180
                        ins = (x, yb) if fd > 0 else (x + w, yb)
                        msp.add_blockref("PARKING_BAY_2500x5000", P(*ins, dx), dxfattribs={"layer": layer, "rotation": rot})
                    else:
                        msp.add_lwpolyline([P(x, yb, dx), P(x + w, yb, dx), P(x + w, yf, dx), P(x, yf, dx)], close=True, dxfattribs={"layer": layer})
                if t == "Accessible":
                    msp.add_blockref("SYM-ACCESSIBLE", P(cx, cy, dx), dxfattribs={"layer": "P-SYMBOL"})
                elif t in ("EV", "VIP", "Reserved"):
                    label = "RES" if t == "Reserved" else t
                    msp.add_text(label, height=0.4 * s, dxfattribs={"layer": "A-TEXT", "insert": P(cx - 0.3, cy, dx)})
                x += w
                xs.append(x)
                total += 1
            if style != "blocks":
                for xi in xs:
                    if style == "stripes_double" and ri in (1, 3, 5, 7) :
                        # one continuous line through the back-to-back pair (drawn once for rows ri, ri+1)
                        msp.add_line(P(xi, yb - DEPTH, dx), P(xi, yb + DEPTH, dx), dxfattribs={"layer": "P-BAYS"})
                    elif style == "stripes_double" and ri in (2, 4, 6, 8):
                        continue
                    else:
                        msp.add_line(P(xi, yb, dx), P(xi, yf, dx), dxfattribs={"layer": "P-BAYS"})
                msp.add_line(P(W_PARK0, yb, dx), P(xs[-1], yb, dx), dxfattribs={"layer": "P-BAYS"})
            # columns on the back line every 3 bays
            if fd > 0 and yb > 0:
                for xi in xs[::3]:
                    msp.add_lwpolyline([P(xi - .3, yb - .3, dx), P(xi + .3, yb - .3, dx), P(xi + .3, yb + .3, dx), P(xi - .3, yb + .3, dx)], close=True, dxfattribs={"layer": "S-COLUMN"})
        # arrows on the one-way aisle
        if one_way_aisle is not None:
            for x in (30, 60, 90):
                msp.add_blockref("ARROW", P(x, one_way_aisle, dx), dxfattribs={"layer": "M-ARROW", "rotation": 0})
            msp.add_text("ONE WAY", height=0.5 * s, dxfattribs={"layer": "A-TEXT", "insert": P(45, one_way_aisle + .6, dx)})
        if big_copies > 1 and copy < big_copies - 1:
            # link road between copies
            msp.add_line(P(120, 40, dx), P(150, 40, dx), dxfattribs={"layer": "C-ROAD-CL"})
    return doc, s, total


def main():
    out = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else os.path.join(os.path.dirname(__file__), "basement")
    os.makedirs(out, exist_ok=True)
    if "--big" in sys.argv:
        n = int(sys.argv[sys.argv.index("--big") + 1])
        doc, s, total = build_floor("BIG", out, style="stripes", big_copies=n)
        msp = doc.modelspace()
        msp.add_line((10, 77), (10, 95), dxfattribs={"layer": "C-ROAD-CL"})
        msp.add_text("ENTRY / EXIT", height=0.8, dxfattribs={"layer": "A-TEXT", "insert": (11, 92)})
        msp.add_text(f"PARKING PROVIDED: {total} CARS", height=1.5, dxfattribs={"layer": "A-TEXT", "insert": (0, -10)})
        doc.saveas(os.path.join(out, "BIG.dxf"))
        print("BIG", total)
        return
    totals = {}
    # B1: mm, double-row single lines, entry west / exit east, ramp east to B2
    doc, s, t = build_floor("B1", out, units_mm=True, style="stripes_double")
    msp = doc.modelspace()
    msp.add_line((10 * s, 77 * s), (10 * s, 100 * s), dxfattribs={"layer": "C-ROAD-CL"})
    msp.add_line((120 * s, 77 * s), (120 * s, 100 * s), dxfattribs={"layer": "C-ROAD-CL"})
    msp.add_blockref("ARROW", (10 * s, 90 * s), dxfattribs={"layer": "M-ARROW", "rotation": 270})
    msp.add_blockref("ARROW", (120 * s, 90 * s), dxfattribs={"layer": "M-ARROW", "rotation": 90})
    msp.add_text("ENTRY", height=800, dxfattribs={"layer": "A-TEXT", "insert": (11.5 * s, 96 * s)})
    msp.add_text("EXIT", height=800, dxfattribs={"layer": "A-TEXT", "insert": (121.5 * s, 96 * s)})
    msp.add_lwpolyline([(120 * s, 40 * s), (132 * s, 40 * s), (142 * s, 40 * s)], dxfattribs={"layer": "RAMP-CL"})
    totals["B1"] = t
    msp.add_text(f"B1 PARKING PROVIDED: {t} CARS", height=1500, dxfattribs={"layer": "A-TEXT", "insert": (0, -8 * s)})
    doc.saveas(os.path.join(out, "B1.dxf"))
    # B2: metres no header, blocks, one-way aisle at y=40 eastbound, ramps east (to B1) and west (to B3)
    doc, s, t = build_floor("B2", out, style="blocks", one_way_aisle=40.0)
    msp = doc.modelspace()
    msp.add_lwpolyline([(144, 40), (132, 40), (120, 40)], dxfattribs={"layer": "RAMP-CL"})
    msp.add_lwpolyline([(10, 40), (-2, 40), (-12, 40)], dxfattribs={"layer": "RAMP-CL"})
    totals["B2"] = t
    msp.add_text(f"B2 PARKING PROVIDED: {t} CARS", height=1.5, dxfattribs={"layer": "A-TEXT", "insert": (0, -8)})
    doc.saveas(os.path.join(out, "B2.dxf"))
    # B3: metres, per-bay stripes, VIP + reserved, ramp west to B2
    doc, s, t = build_floor("B3", out, style="stripes")
    doc.header["$INSUNITS"] = 6
    msp = doc.modelspace()
    msp.add_lwpolyline([(-14, 40), (-2, 40), (10, 40)], dxfattribs={"layer": "RAMP-CL"})
    totals["B3"] = t
    msp.add_text(f"B3 PARKING PROVIDED: {t} CARS", height=1.5, dxfattribs={"layer": "A-TEXT", "insert": (0, -8)})
    doc.saveas(os.path.join(out, "B3.dxf"))
    print(totals, sum(totals.values()))


if __name__ == "__main__":
    main()
