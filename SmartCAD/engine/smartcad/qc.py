"""Automated checks before a model is handed over. Every finding has a severity, a place and a fix hint."""
from __future__ import annotations

import re
from collections import defaultdict, Counter, deque

from shapely.geometry import Point

from .ingest import TEXT_TOTAL
from .network import Link, Connector


def run(drawings, bays, stats, net, unassigned, cfg):
    F = []   # (severity, check, floor, where(x,y)|None, message)

    def add(sev, check, floor, where, msg):
        F.append({"severity": sev, "check": check, "floor": floor, "x": round(where[0], 2) if where else None,
                  "y": round(where[1], 2) if where else None, "message": msg})

    for floor, sev, msg in net.flags:
        add(sev, "Drawing interpretation", floor, None, msg)
    for d in drawings:
        for n in d.notes:
            add("review", "Drawing interpretation", d.floor, None, n)

    # --- links / connectors
    entries = [l for l in net.links if net.nodes[l.start_node].get("gate") in ("entry", "gate")]
    exits = [l for l in net.links if net.nodes[l.end_node].get("gate") in ("exit", "gate")]
    if not entries:
        add("error", "Circulation continuity", None, None, "No entry found. Label entries with ENTRY/IN text near the road end, or draw the access road on the centreline layer.")
    if not exits:
        add("error", "Circulation continuity", None, None, "No exit found. Label exits with EXIT/OUT text near the road end.")
    for l in net.links:
        start_gate = net.nodes[l.start_node].get("gate")
        end_gate = net.nodes[l.end_node].get("gate")
        if not l.ins and not l.outs:
            add("error", "Disconnected links", l.floor, l.coords[0], f"Link {l.no} ({l.name}) has no connectors at either end")
        elif not l.outs and not end_gate:
            add("error", "Missing connectors", l.floor, l.coords[-1], f"Link {l.no} ends with no way on (no connector)")
        elif not l.ins and not start_gate:
            add("error", "Missing connectors", l.floor, l.coords[0], f"Link {l.no} has no way in (no connector)")
        if l.lane_width < cfg.min_lane_width:
            add("warning", "Lane widths", l.floor, l.coords[0], f"Link {l.no} lane width {l.lane_width:.2f} m is below {cfg.min_lane_width} m")
        if getattr(l, "raw_lane_width", l.lane_width) > cfg.max_lane_width + 0.01:
            add("info", "Lane widths", l.floor, l.coords[0], f"Link {l.no}: {l.raw_lane_width:.2f} m of road for one lane, lane width capped at {cfg.max_lane_width} m")
        if l.edge.width_src == "default" and l is l.edge.links[0]:
            add("review", "Lane widths", l.floor, l.coords[0], f"Edge {l.edge.id}: width not measurable from the drawing, default {l.edge.width:.1f} m used")
    # duplicate connectors
    seen = Counter((c.frm.no, c.to.no, c.from_lane, c.to_lane) for c in net.connectors)
    for k, n in seen.items():
        if n > 1:
            add("error", "Duplicate objects", None, None, f"{n} identical connectors from link {k[0]} to link {k[1]}")
    for ca in net.conflicts:
        if ca.kind == "overlap":
            add("warning", "Duplicate objects", ca.floor, ca.point, f"Links {ca.a.no} and {ca.b.no} overlap (not a junction). Check for a duplicated road in the drawing.")

    # reachability over the directed link/connector graph
    def bfs(starts, forward=True):
        seen = set(id(s) for s in starts)
        q = deque(starts)
        while q:
            l = q.popleft()
            nxt = [c.to for c in l.outs] if forward else [c.frm for c in l.ins]
            for m in nxt:
                if id(m) not in seen:
                    seen.add(id(m)); q.append(m)
        return seen
    if entries and exits:
        reach = bfs(entries, True)
        back = bfs(exits, False)
        bad_in = [l for l in net.links if id(l) not in reach]
        bad_out = [l for l in net.links if id(l) not in back]
        for l in bad_in[:200]:
            add("error", "Circulation continuity", l.floor, l.coords[0], f"Link {l.no} ({l.name}) cannot be reached from any entry")
        for l in bad_out[:200]:
            add("error", "Circulation continuity", l.floor, l.coords[-1], f"Link {l.no} ({l.name}) has no route to an exit")

    # conflict areas
    for ca in net.conflicts:
        if ca.status == "UNDETERMINED":
            add("review", "Conflict areas", ca.floor, ca.point, f"Conflict area {ca.no} ({ca.kind}, {_nm(ca.a)} x {_nm(ca.b)}): {ca.reason}")
    node_pts = [Point(d["pt"]) for d in net.nodes.values()]
    from shapely.strtree import STRtree
    nt = STRtree(node_pts) if node_pts else None
    for ca in net.conflicts:
        if ca.kind in ("crossing", "merge") and nt is not None:
            h = nt.query_nearest(Point(ca.point), max_distance=15)
            if len(h) == 0:
                add("warning", "Conflict areas", ca.floor, ca.point, f"Conflict area {ca.no} is more than 15 m from any junction; check its position")

    # --- parking
    expected = []
    for d in drawings:
        for t in d.texts:
            m = TEXT_TOTAL.search(t.text)
            if m:
                expected.append((d.floor, int(m.group(1).replace(",", "")), t.text.strip()))
    per_floor = Counter(b.floor for b in bays)
    for floor, n, txt in expected:
        got = per_floor.get(floor, 0)
        if got == n:
            add("info", "Parking count", floor, None, f"Count matches the drawing note '{txt}': {got}")
        else:
            add("error", "Parking count", floor, None, f"Drawing note '{txt}' says {n}, SmartCAD found {got} ({got - n:+d}). Check the overlay.")
    for floor, s in stats.items():
        add("info", "Parking count", floor, None, f"{s['candidates']} bay shapes found, {s['duplicates_removed']} duplicates removed, {s['bays']} bays counted")
    labels = Counter((b.floor, b.label) for b in bays if b.label)
    for (floor, lab), n in labels.items():
        if n > 1:
            add("warning", "Parking count", floor, None, f"Bay number '{lab}' appears {n} times in the drawing")
    for b in bays:
        for f in b.flags:
            add("review", "Uncertain bays", b.floor, b.center, f"{b.pid}: {f}")
    zone_tot = sum(1 for b in bays if b.zone)
    add("info", "Parking count", None, None, f"{len(bays)} bays in inventory; {zone_tot} in zones; {len(bays) - zone_tot} without an aisle")
    return F


def _nm(o):
    return f"link {o.no}" if isinstance(o, Link) else f"connector {o.no}"
