"""Write the deliverables: Vissim INPX, a Vissim COM build script + network JSON, and the Excel inventory."""
from __future__ import annotations

import json
import os
from collections import Counter, defaultdict
from xml.sax.saxutils import quoteattr

from .network import Link, Connector

TYPES = ["Standard", "Accessible", "EV", "VIP", "Reserved", "Motorcycle"]


def _levels(net):
    return {f: i + 1 for i, f in enumerate(net.levels)}


def network_dict(net, bays):
    lv = _levels(net)
    return {
        "levels": [{"no": lv[f], "name": f, "z": z} for f, z in net.levels.items()],
        "links": [{"no": l.no, "name": l.name, "level": lv[l.floor], "kind": l.kind, "lanes": l.lanes,
                   "lane_width": l.lane_width, "points": [[round(x, 3), round(y, 3), round(z, 3)] for x, y, z in l.coords]}
                  for l in net.links],
        "connectors": [{"no": c.no, "name": c.name, "from": c.frm.no, "from_lane": c.from_lane, "from_pos": round(c.frm.length, 3),
                        "to": c.to.no, "to_lane": c.to_lane, "to_pos": 0.0, "lanes": c.nlanes,
                        "points": [[round(x, 3), round(y, 3), round(z, 3)] for x, y, z in c.coords[1:-1]]}
                       for c in net.connectors],
        "conflict_areas": [{"no": ca.no, "link1": ca.a.no, "link2": ca.b.no, "kind": ca.kind, "status": ca.status,
                            "reason": ca.reason, "x": round(ca.point[0], 2), "y": round(ca.point[1], 2)} for ca in net.conflicts],
        "parking_lots": [{"no": b.lot_no, "name": f"{b.pid} {b.zone} {b.aisle_id}", "parking_id": b.pid, "zone": b.zone_no,
                          "zone_id": b.zone, "aisle_id": b.aisle_id, "type": b.type, "link": b.link_no, "lane": getattr(b, "lane", 1),
                          "pos": b.link_pos, "length": round(b.lot_len, 3)}
                         for b in bays if b.link_no],
    }


def write_inpx(net, bays, path, version="2024.00"):
    lv = _levels(net)
    o = ['<?xml version="1.0" encoding="UTF-8"?>',
         f'<network xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="2" vissimVersion="{version}" '
         f'units="METRIC" leftHandTraffic="false">',
         '  <conflictAreas>']
    for ca in net.conflicts:
        o.append(f'    <conflictArea no="{ca.no}" link1="{ca.a.no}" link2="{ca.b.no}" status="{ca.status}"/>')
    o.append('  </conflictAreas>')
    o.append('  <levels>')
    for f, z in net.levels.items():
        o.append(f'    <level no="{lv[f]}" name={quoteattr(f)} zCoord="{z:.3f}"/>')
    o.append('  </levels>')
    o.append('  <links>')
    for l in net.links:
        o.append(f'    <link no="{l.no}" name={quoteattr(l.name)} level="{lv[l.floor]}" linkBehavType="1" displayType="1">')
        o.append('      <geometry>\n        <linkPolyPts>')
        for x, y, z in l.coords:
            o.append(f'          <linkPolyPoint x="{x:.3f}" y="{y:.3f}" zOffset="{z:.3f}"/>')
        o.append('        </linkPolyPts>\n      </geometry>\n      <lanes>')
        for _ in range(l.lanes):
            o.append(f'        <lane width="{l.lane_width:.3f}"/>')
        o.append('      </lanes>\n    </link>')
    for c in net.connectors:
        o.append(f'    <link no="{c.no}" name={quoteattr(c.name)} linkBehavType="1" displayType="1">')
        o.append(f'      <fromLinkEndPt lane="{c.frm.no} {c.from_lane}" pos="{c.frm.length:.3f}"/>')
        o.append('      <geometry>\n        <points3D>')
        for x, y, z in c.coords[1:-1]:
            o.append(f'          <point3D x="{x:.3f}" y="{y:.3f}" zOffset="{z:.3f}"/>')
        o.append('        </points3D>\n      </geometry>\n      <lanes>')
        for _ in range(c.nlanes):
            o.append('        <lane/>')
        o.append('      </lanes>')
        o.append(f'      <toLinkEndPt lane="{c.to.no} {c.to_lane}" pos="0.000"/>')
        o.append('    </link>')
    o.append('  </links>')
    o.append('  <parkingLots>')
    for b in bays:
        if not b.link_no:
            continue
        o.append(f'    <parkingLot no="{b.lot_no}" name={quoteattr(f"{b.pid} {b.zone} {b.aisle_id} {b.type}")} '
                 f'type="REALPARKSPOTS" lane="{b.link_no} {getattr(b, 'lane', 1)}" pos="{b.link_pos:.3f}" length="{b.lot_len:.3f}" zone="{b.zone_no}"/>')
    o.append('  </parkingLots>')
    o.append('</network>')
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(o) + "\n")


COM_SCRIPT = r'''"""
Build the SmartCAD network inside PTV Vissim through its COM interface, then save an editable .inpx.

Run on the Windows PC that has Vissim installed (2020 or newer):
    pip install pywin32
    python build_vissim.py                 # uses network.json next to this file
    python build_vissim.py network.json MyModel.inpx

Vissim computes conflict areas itself from the overlapping links and connectors; this script then sets
each one's priority from SmartCAD's analysis (network.json -> conflict_areas).
"""
import json
import os
import sys

import win32com.client as com

here = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "network.json")
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "model_com.inpx")
net = json.load(open(src, encoding="utf-8"))
problems = []


def setatt(obj, att, val, label):
    try:
        obj.SetAttValue(att, val)
        return True
    except Exception as ex:
        problems.append(f"{label}: could not set {att}={val!r} ({ex})")
        return False


def wkt(points):
    return "LINESTRING Z(" + ", ".join(f"{x} {y} {z}" for x, y, z in points) + ")"


V = com.Dispatch("Vissim.Vissim")
V.New()
N = V.Net

for lv in net["levels"]:
    try:
        L = N.Levels.ItemByKey(lv["no"]) if lv["no"] == 1 and N.Levels.Count else N.Levels.AddLevel(lv["no"])
        setatt(L, "Name", lv["name"], f"level {lv['no']}")
        setatt(L, "zCoord", lv["z"], f"level {lv['no']}")
    except Exception as ex:
        problems.append(f"level {lv['no']}: {ex}")

print(f"links: {len(net['links'])}")
for l in net["links"]:
    try:
        lk = N.Links.AddLink(l["no"], wkt(l["points"]), [l["lane_width"]] * l["lanes"])
        setatt(lk, "Name", l["name"], f"link {l['no']}")
        setatt(lk, "Level", l["level"], f"link {l['no']}")
    except Exception as ex:
        problems.append(f"link {l['no']}: {ex}")

print(f"connectors: {len(net['connectors'])}")
for c in net["connectors"]:
    try:
        fl = N.Links.ItemByKey(c["from"]).Lanes.ItemByKey(c["from_lane"])
        tl = N.Links.ItemByKey(c["to"]).Lanes.ItemByKey(c["to_lane"])
        fpos = min(c["from_pos"], N.Links.ItemByKey(c["from"]).AttValue("Length2D") - 0.001)
        cn = N.Links.AddConnector(c["no"], fl, fpos, tl, c["to_pos"], c["lanes"], wkt(c["points"]) if c["points"] else "LINESTRING Z EMPTY")
        setatt(cn, "Name", c["name"], f"connector {c['no']}")
    except Exception as ex:
        problems.append(f"connector {c['no']}: {ex}")

print(f"parking lots: {len(net['parking_lots'])}")
for p in net["parking_lots"]:
    try:
        lane = N.Links.ItemByKey(p["link"]).Lanes.ItemByKey(p["lane"])
        pl = N.ParkingLots.AddParkingLot(p["no"], lane, p["pos"])
        setatt(pl, "Name", p["name"], f"parking lot {p['no']}")
        setatt(pl, "Length", p["length"], f"parking lot {p['no']}")
        for t in ("REALPARKSPOTS", "REALPARKINGSPOTS"):
            try:
                pl.SetAttValue("Type", t)
                break
            except Exception:
                pass
        setatt(pl, "Zone", p["zone"], f"parking lot {p['no']}")
    except Exception as ex:
        problems.append(f"parking lot {p['no']}: {ex}")

# conflict-area priorities
want = {}
for ca in net["conflict_areas"]:
    want[(ca["link1"], ca["link2"])] = ca["status"]
    flip = {"ONEYIELDSTWO": "TWOYIELDSONE", "TWOYIELDSONE": "ONEYIELDSTWO"}.get(ca["status"], ca["status"])
    want[(ca["link2"], ca["link1"])] = flip
set_n = 0
for ca in N.ConflictAreas.GetAll():
    k = (int(ca.AttValue("Link1")), int(ca.AttValue("Link2")))
    st = want.get(k)
    if st and st != "UNDETERMINED":
        if setatt(ca, "Status", st, f"conflict area {k}"):
            set_n += 1
print(f"conflict areas in Vissim: {N.ConflictAreas.Count}, priorities set: {set_n}")

V.SaveNetAs(out)
print("saved", out)
if problems:
    with open(os.path.join(here, "build_vissim_problems.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(problems))
    print(f"{len(problems)} problems written to build_vissim_problems.txt")
'''


def write_com(net, bays, outdir):
    with open(os.path.join(outdir, "network.json"), "w", encoding="utf-8") as f:
        json.dump(network_dict(net, bays), f, indent=1)
    with open(os.path.join(outdir, "build_vissim.py"), "w", encoding="utf-8") as f:
        f.write(COM_SCRIPT)


# ===================================================================== Excel

def write_excel(bays, net, aisles, floors_order, path, project="SmartCAD"):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.table import Table, TableStyleInfo
    from openpyxl.chart import BarChart, Reference

    wb = Workbook()
    hdr_fill = PatternFill("solid", fgColor="1F2937")
    hdr_font = Font(bold=True, color="FFFFFF")
    bold = Font(bold=True)

    # --- Inventory
    ws = wb.active
    ws.title = "Inventory"
    cols = ["Zone ID", "Aisle ID", "Parking ID", "Parking Type", "Floor", "Status",
            "Vissim Parking Lot No", "Vissim Link", "Link Position (m)", "Bay Width (m)", "Bay Depth (m)",
            "X", "Y", "Drawing Label", "Type Source", "Review Note"]
    ws.append(cols)
    for b in bays:
        ws.append([b.zone or "-", b.aisle_id or "-", b.pid, b.type, b.floor, "Active" if b.zone else "Review",
                   b.lot_no if b.link_no else None, b.link_no or None, b.link_pos if b.link_no else None,
                   round(b.width, 2), round(b.depth, 2), round(b.center[0], 3), round(b.center[1], 3),
                   b.label or "", b.type_source, "; ".join(b.flags)])
    n = len(bays) + 1
    tab = Table(displayName="Inventory", ref=f"A1:{get_column_letter(len(cols))}{max(n, 2)}")
    tab.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True)
    ws.add_table(tab)
    ws.freeze_panes = "A2"
    for i, w in enumerate([9, 9, 11, 13, 8, 9, 12, 11, 12, 10, 10, 13, 13, 12, 18, 50], 1):
        ws.column_dimensions[get_column_letter(i)].width = w

    rng = lambda col: f"Inventory!${col}$2:${col}${max(n, 2)}"
    Z, A, P, T, F, S = (rng(c) for c in "ABCDEF")

    def header(sheet, row, values):
        sheet.append(values) if row is None else None
        for c in sheet[sheet.max_row]:
            c.fill, c.font = hdr_fill, hdr_font

    # --- By aisle
    sa = wb.create_sheet("By Aisle")
    header(sa, None, ["Aisle ID", "Zone ID", "Floor", "Vissim Links", "Aisle Kind", "Width (m)", "One-way"] + TYPES + ["Total", "Active"])
    for e in aisles:
        r = sa.max_row + 1
        row = [e.aisle_id, e.zone_id, e.floor, ", ".join(str(l.no) for l in e.links), e.kind, round(e.width, 2), "Yes" if e.oneway else "No"]
        row += [f'=COUNTIFS({A},$A{r},{T},"{t}")' for t in TYPES]
        row += [f"=COUNTIFS({A},$A{r})", f'=COUNTIFS({A},$A{r},{S},"Active")']
        sa.append(row)
    sa.freeze_panes = "A2"

    # --- By zone
    sz = wb.create_sheet("By Zone")
    header(sz, None, ["Zone ID", "Aisles", "Floor", "Vissim Zone No"] + TYPES + ["Total", "Active"])
    for e in aisles:
        r = sz.max_row + 1
        sz.append([e.zone_id, e.aisle_id, e.floor, e.zone_no] + [f'=COUNTIFS({Z},$A{r},{T},"{t}")' for t in TYPES]
                  + [f"=COUNTIFS({Z},$A{r})", f'=COUNTIFS({Z},$A{r},{S},"Active")'])
    sz.freeze_panes = "A2"

    # --- By floor
    sf = wb.create_sheet("By Floor")
    header(sf, None, ["Floor", "Aisles"] + TYPES + ["Total", "Active"])
    for f in floors_order:
        r = sf.max_row + 1
        sf.append([f, sum(1 for e in aisles if e.floor == f)] + [f'=COUNTIFS({F},$A{r},{T},"{t}")' for t in TYPES]
                  + [f"=COUNTIFS({F},$A{r})", f'=COUNTIFS({F},$A{r},{S},"Active")'])
    r = sf.max_row + 1
    sf.append(["Total", f"=SUM(B2:B{r-1})"] + [f"=SUM({get_column_letter(c)}2:{get_column_letter(c)}{r-1})" for c in range(3, 3 + len(TYPES) + 2)])
    for c in sf[r]:
        c.font = bold

    # --- By type
    st = wb.create_sheet("By Type")
    header(st, None, ["Parking Type", "Spaces", "Share"])
    for i, t in enumerate(TYPES, 2):
        st.append([t, f'=COUNTIFS({T},"{t}")', f"=IF($B${len(TYPES)+2}=0,0,B{i}/$B${len(TYPES)+2})"])
        st[f"C{i}"].number_format = "0.0%"
    st.append(["Total", f"=SUM(B2:B{len(TYPES)+1})", ""])
    st[f"A{len(TYPES)+2}"].font = st[f"B{len(TYPES)+2}"].font = bold
    ch = BarChart(); ch.title = "Parking by type"; ch.y_axis.title = "Spaces"
    ch.add_data(Reference(st, min_col=2, min_row=1, max_row=len(TYPES) + 1), titles_from_data=True)
    ch.set_categories(Reference(st, min_col=1, min_row=2, max_row=len(TYPES) + 1))
    ch.legend = None
    st.add_chart(ch, "E2")

    # --- Summary (first sheet)
    sm = wb.create_sheet("Summary", 0)
    sm["A1"] = f"{project}: parking supply summary"; sm["A1"].font = Font(bold=True, size=14)
    rows = [("Total parking spaces", f"=COUNTA({P})"),
            ("Active spaces", f'=COUNTIFS({S},"Active")'),
            ("Spaces needing review (no aisle)", f'=COUNTIFS({S},"Review")'),
            ("Floors", len(floors_order)),
            ("Parking aisles", len(aisles)),
            ("Zones", len(aisles))]
    rows += [(f"{t} spaces", f'=COUNTIFS({T},"{t}")') for t in TYPES]
    rows += [("Vissim links", len(net.links)), ("Vissim connectors", len(net.connectors)),
             ("Vissim conflict areas", len(net.conflicts)), ("Vissim parking lots", sum(1 for b in bays if b.link_no))]
    for i, (k, v) in enumerate(rows, 3):
        sm[f"A{i}"], sm[f"B{i}"] = k, v
        sm[f"A{i}"].font = bold if i < 6 else Font()
    sm["A" + str(len(rows) + 5)] = ("Parking IDs, zone IDs and aisle IDs here are the same ones written to the Vissim model: "
                                    "parking lot number = numeric part of the Parking ID, parking lot zone = zone number, "
                                    "and every lot's name starts with its Parking ID.")
    sm["A" + str(len(rows) + 5)].alignment = Alignment(wrap_text=True, vertical="top")
    sm.merge_cells(f"A{len(rows)+5}:D{len(rows)+7}")
    sm.column_dimensions["A"].width = 36; sm.column_dimensions["B"].width = 14
    for sh in (sa, sz, sf, st):
        for i in range(1, sh.max_column + 1):
            sh.column_dimensions[get_column_letter(i)].width = 13
    wb.save(path)


def summary(net, bays, aisles, floors_order, findings):
    sev = Counter(f["severity"] for f in findings)
    per_floor = {f: Counter(b.type for b in bays if b.floor == f) for f in floors_order}
    return {
        "floors": floors_order,
        "links": len(net.links),
        "connectors": len(net.connectors),
        "conflict_areas": len(net.conflicts),
        "conflict_areas_by_kind": dict(Counter(c.kind for c in net.conflicts)),
        "conflict_areas_undetermined": sum(1 for c in net.conflicts if c.status == "UNDETERMINED"),
        "aisles": len(aisles),
        "zones": len(aisles),
        "parking_spaces": len(bays),
        "parking_by_type": dict(Counter(b.type for b in bays)),
        "parking_by_floor": {f: sum(c.values()) for f, c in per_floor.items()},
        "parking_without_aisle": sum(1 for b in bays if not b.zone),
        "findings": dict(sev),
    }
