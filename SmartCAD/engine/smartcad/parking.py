"""Tie bays to aisles, number aisles/zones/bays, and place one Vissim parking lot per bay."""
from __future__ import annotations

import math
from collections import defaultdict

import numpy as np
from shapely.geometry import Point
from shapely.strtree import STRtree

from .geom import unit


def assign(bays, net, cfg, flags):
    by_floor = defaultdict(list)
    for e in net.edges:
        by_floor[e.floor].append(e)
    trees = {f: STRtree([e.geom for e in es]) for f, es in by_floor.items()}
    unassigned = []
    for b in bays:
        es = by_floor.get(b.floor)
        if not es:
            unassigned.append(b); continue
        n = b.normal("front")
        fm = b.front_mid()
        ap = Point(fm[0] + n[0] * b.half_aisle, fm[1] + n[1] * b.half_aisle)
        best = None
        for h in trees[b.floor].query(ap.buffer(8.0)):
            e = es[int(h)]
            d = e.geom.distance(ap)
            s = e.geom.project(ap)
            a = e.geom.interpolate(max(0, s - 0.5)); c = e.geom.interpolate(min(e.geom.length, s + 0.5))
            t = unit((c.x - a.x, c.y - a.y))
            along = abs(t[0] * n[0] + t[1] * n[1])     # 0 = edge runs along the bay front
            score = d + along * 6 + (0 if e.kind == "aisle" else 1.0)
            if best is None or score < best[0]:
                best = (score, d, e)
        if best is None or best[1] > 8:
            unassigned.append(b)
            continue
        if best[1] > 4:
            b.flags.append(f"Aisle is {best[1]:.1f} m from where it should be; check the bay's aisle")
        b.aisle = best[2]
    for b in unassigned:
        b.flags.append("No aisle found next to this bay: not connected to the Vissim network")
    return unassigned


def number(bays, net, floors_order, cfg):
    """Aisle IDs, zone IDs and parking IDs in a stable reading order: floor, aisle (top-left first), along aisle."""
    fidx = {f: i for i, f in enumerate(floors_order)}
    served = defaultdict(list)
    for b in bays:
        if b.aisle is not None:
            served[id(b.aisle)].append(b)
    aisles = [e for e in net.edges if id(e) in served]
    def akey(e):
        m = e.geom.interpolate(0.5, normalized=True)
        return (fidx[e.floor], -round(m.y / 3), round(m.x / 3))
    aisles.sort(key=akey)
    width = max(2, len(str(len(aisles))))
    zw = max(3, len(str(len(aisles))))
    for i, e in enumerate(aisles, 1):
        e.aisle_id = f"A{i:0{width}d}"
        e.zone_id = f"Z{i:0{zw}d}"
        e.zone_no = i
    total = sum(len(v) for v in served.values()) + sum(1 for b in bays if b.aisle is None)
    pw = max(4, len(str(total)))
    k = 0
    ordered = []
    for e in aisles:
        bs = served[id(e)]
        g = e.geom
        def bkey(b):
            c = Point(b.center)
            s = g.project(c)
            a = g.interpolate(max(0, s - 0.5)); d = g.interpolate(min(g.length, s + 0.5))
            t = unit((d.x - a.x, d.y - a.y))
            side = (t[0] * (c.y - a.y) - t[1] * (c.x - a.x)) > 0     # left of the aisle first
            return (0 if side else 1, round(s, 2))
        for b in sorted(bs, key=bkey):
            k += 1
            b.pid = f"P{k:0{pw}d}"
            b.lot_no = k
            b.aisle_id, b.zone = e.aisle_id, e.zone_id
            b.zone_no = e.zone_no
            ordered.append(b)
    for b in sorted((b for b in bays if b.aisle is None), key=lambda b: (fidx[b.floor], -b.center[1], b.center[0])):
        k += 1
        b.pid = f"P{k:0{pw}d}"
        b.lot_no = k
        b.aisle_id, b.zone, b.zone_no = "", "", 0
        ordered.append(b)
    return ordered, aisles


def net_drive_left(net):
    return getattr(net, "drive_side", "right") == "left"


def place_lots(bays, net, flags):
    """One Vissim parking lot per bay on the link that passes its front (the near-side link on two-way aisles)."""
    per_link = defaultdict(list)
    for b in bays:
        e = b.aisle
        if e is None or not e.links:
            continue
        c = Point(b.center)
        best = None
        for l in e.links:
            line = l.line
            s = line.project(c)
            a = line.interpolate(max(0, s - 0.5)); d = line.interpolate(min(line.length, s + 0.5))
            t = unit((d.x - a.x, d.y - a.y))
            left = (t[0] * (c.y - a.y) - t[1] * (c.x - a.x)) > 0
            near = line.distance(c)
            if best is None or near < best[0]:
                best = (near, l, s)
        _, l, s = best
        b.lane = 1
        if l.lanes >= 2 and l.kind == "aisle":
            line = l.line
            a = line.interpolate(max(0, s - 0.5)); d = line.interpolate(min(line.length, s + 0.5))
            t = unit((d.x - a.x, d.y - a.y))
            left = (t[0] * (c.y - a.y) - t[1] * (c.x - a.x)) > 0
            kerb_left = net_drive_left(net)
            b.lane = 1 if left == kerb_left else l.lanes
        fe = b.front_edge()
        line = l.line
        s0 = line.project(Point(fe[0])); s1 = line.project(Point(fe[1]))
        length = max(1.5, abs(s1 - s0) * 0.9)
        b.link_no, b.link_pos, b.lot_len = l.no, min(s0, s1) + abs(s1 - s0) * 0.05, length
        per_link[(l.no, b.lane)].append((b, l))
    for (lno, _lane), lst in per_link.items():
        lst.sort(key=lambda r: r[0].link_pos)
        L = lst[0][1].length
        prev_end = 0.0
        for b, l in lst:
            orig = b.link_pos
            pos = max(b.link_pos, prev_end + 0.01, 0.0)
            if pos + b.lot_len > L:
                pos = max(prev_end + 0.01, L - b.lot_len)
            if pos + b.lot_len > L:
                b.lot_len = max(0.5, L - pos - 0.01)
            if abs(pos - orig) > 1.5:
                b.flags.append(f"Parking lot moved {pos - orig:+.1f} m along link {lno} to fit (link shorter than the bay row)")
            b.link_pos = round(pos, 3)
            prev_end = pos + b.lot_len
