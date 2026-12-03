"""End to end: drawings in, Vissim model + Excel + overlay + reports out."""
from __future__ import annotations

import csv
import json
import os
import time

from .config import Config
from .ingest import read_any
from .bays import detect_bays
from .network import build_network
from . import parking, qc, exports, report


def run(inputs, outdir, cfg: Config, project="SmartCAD project", log=print):
    """inputs: list of (path, floor_name_or_None). Floors are stacked in the order given (first = top)."""
    t0 = time.time()
    os.makedirs(outdir, exist_ok=True)
    drawings = []
    for path, floor in inputs:
        drawings.extend(read_any(path, floor, cfg))
    log(f"read {len(drawings)} floor(s): " + ", ".join(f"{d.floor} ({d.source}, {d.scale_source})" for d in drawings))

    floors = []
    stats = {}
    all_bays = []
    for d in drawings:
        bays, st = detect_bays(d, cfg)
        stats[d.floor] = st
        floors.append((d, bays))
        all_bays.extend(bays)
        log(f"  {d.floor}: {st['bays']} bays ({st['candidates']} shapes, {st['duplicates_removed']} duplicates)")

    net = build_network(floors, cfg)
    log(f"network: {len(net.edges)} road/aisle edges, {len(net.links)} links, {len(net.connectors)} connectors, {len(net.conflicts)} conflict areas")

    unassigned = parking.assign(all_bays, net, cfg, net.flags)
    order = [d.floor for d in drawings]
    bays, aisles = parking.number(all_bays, net, order, cfg)
    parking.place_lots(bays, net, net.flags)

    findings = qc.run(drawings, bays, stats, net, unassigned, cfg)
    summ = exports.summary(net, bays, aisles, order, findings)

    exports.write_inpx(net, bays, os.path.join(outdir, "model.inpx"))
    exports.write_com(net, bays, outdir)
    exports.write_excel(bays, net, aisles, order, os.path.join(outdir, "parking_inventory.xlsx"), project)
    for d in drawings:
        with open(os.path.join(outdir, f"overlay_{d.floor}.svg"), "w", encoding="utf-8") as f:
            f.write(report.overlay_svg(d, bays, net, findings))
    with open(os.path.join(outdir, "validation.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["severity", "check", "floor", "x", "y", "message"])
        w.writeheader(); w.writerows(findings)
    summ["seconds"] = round(time.time() - t0, 1)
    with open(os.path.join(outdir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(summ, f, indent=1)
    files = [("model.inpx", "Vissim network (links, connectors, conflict areas, parking lots)"),
             ("build_vissim.py", "Builds the same network inside Vissim through COM and saves model_com.inpx"),
             ("network.json", "Network data used by build_vissim.py"),
             ("parking_inventory.xlsx", "Parking inventory with zone, aisle and parking IDs, and totals"),
             *[(f"overlay_{d.floor}.svg", f"Overlay for {d.floor}") for d in drawings],
             ("validation.csv", "Every check result"), ("summary.json", "Totals")]
    report.write_report(os.path.join(outdir, "report.html"), project, drawings, bays, net, aisles, findings, summ, files)
    log(f"done in {summ['seconds']} s -> {outdir}")
    return summ, findings
