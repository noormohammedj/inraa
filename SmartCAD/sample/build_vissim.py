"""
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
