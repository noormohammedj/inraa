"""Road topology: centrelines + aisles derived from bay rows -> graph -> Vissim links, connectors, conflict areas."""
from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
from shapely import unary_union, set_precision
from shapely import intersection as shp_intersection
from shapely.geometry import LineString, Point, MultiLineString
from shapely.strtree import STRtree

from .config import Config
from .geom import unit, turn_angle
from .ingest import Drawing

RANK = {"road": 3, "ramp": 3, "aisle": 1}
TRACE = lambda *a: None


@dataclass
class Edge:
    id: int
    floor: str
    kind: str                  # aisle | road | ramp
    geom: LineString
    u: object = None           # node ids (after unification)
    v: object = None
    width: float = 6.0
    width_src: str = "default"
    oneway: bool = False
    arrow_votes: int = 0
    gate_u: str | None = None  # entry | exit | gate
    gate_v: str | None = None
    zu: float = 0.0
    zv: float = 0.0
    flags: list = field(default_factory=list)
    aisle_id: str = ""
    links: list = field(default_factory=list)


@dataclass
class Link:
    no: int
    name: str
    floor: str
    kind: str
    edge: Edge
    dir: int                   # +1 along edge geometry, -1 against
    coords: list               # [(x, y, z)]
    lanes: int
    lane_width: float
    start_node: object = None
    end_node: object = None
    ins: list = field(default_factory=list)
    outs: list = field(default_factory=list)

    @property
    def line(self):
        return LineString([(x, y) for x, y, _ in self.coords])

    @property
    def length(self):
        return self.line.length


@dataclass
class Connector:
    no: int
    name: str
    floor: str
    frm: Link
    to: Link
    from_lane: int
    to_lane: int
    nlanes: int
    coords: list
    turn: float
    node: object
    lane_width: float = 3.0

    @property
    def line(self):
        return LineString([(x, y) for x, y, _ in self.coords])

    @property
    def kind(self):
        return "connector"


@dataclass
class ConflictArea:
    no: int
    a: object                  # Link or Connector (Vissim "link1")
    b: object                  # "link2"
    kind: str                  # crossing | merge | diverge | overlap
    status: str                # PASSIVE | ONEYIELDSTWO | TWOYIELDSONE | UNDETERMINED
    reason: str
    point: tuple
    floor: str


@dataclass
class Network:
    edges: list
    links: list
    connectors: list
    conflicts: list
    nodes: dict                # node id -> {"pt":(x,y), "floor":..., "edges":[...]}
    flags: list
    levels: dict               # floor -> z


# ===================================================================== aisles from bays

def derive_aisles(bays, centerlines, cfg: Config):
    """Group bays into rows by the aisle they face and return aisle centreline candidates."""
    items = []
    for b in bays:
        n = b.normal("front")
        fm = b.front_mid()
        ap = (fm[0] + n[0] * b.half_aisle, fm[1] + n[1] * b.half_aisle)
        t = (-n[1], n[0])
        ang = math.degrees(math.atan2(t[1], t[0])) % 180
        if ang > 179:
            ang -= 180
        items.append((ang, ap, b))
    if not items:
        return []
    out = []
    items.sort(key=lambda r: r[0])
    # cluster by axis angle (3 deg)
    groups, cur = [], [items[0]]
    for it in items[1:]:
        if it[0] - cur[-1][0] <= 3:
            cur.append(it)
        else:
            groups.append(cur); cur = [it]
    groups.append(cur)
    for g in groups:
        th = math.radians(float(np.median([r[0] for r in g])))
        t = (math.cos(th), math.sin(th))
        nn = (-t[1], t[0])
        rows = sorted(((r[1][0] * nn[0] + r[1][1] * nn[1], r[1][0] * t[0] + r[1][1] * t[1], r[2]) for r in g), key=lambda r: r[0])
        # cluster by offset (1.2 m)
        oc, cur = [], [rows[0]]
        for r in rows[1:]:
            if r[0] - cur[-1][0] <= 1.2:
                cur.append(r)
            else:
                oc.append(cur); cur = [r]
        oc.append(cur)
        for c in oc:
            off = float(np.median([r[0] for r in c]))
            c.sort(key=lambda r: r[1])
            segs, cur2 = [], [c[0]]
            for r in c[1:]:
                if r[1] - cur2[-1][1] > 14:
                    segs.append(cur2); cur2 = [r]
                else:
                    cur2.append(r)
            segs.append(cur2)
            for sgrp in segs:
                wmax = max(r[2].width for r in sgrp)
                s0, s1 = sgrp[0][1] - wmax / 2 - 2.0, sgrp[-1][1] + wmax / 2 + 2.0
                p0 = (s0 * t[0] + off * nn[0], s0 * t[1] + off * nn[1])
                p1 = (s1 * t[0] + off * nn[0], s1 * t[1] + off * nn[1])
                halves = [r[2].half_aisle for r in sgrp]
                out.append({"geom": LineString([p0, p1]), "width": 2 * float(np.median(halves)), "nbays": len(sgrp)})
    # drop aisles that a drawn centreline already covers
    if centerlines:
        ct = STRtree([c["geom"] for c in centerlines])
        keep = []
        for a in out:
            g = a["geom"]
            covered = 0.0
            for h in ct.query(g.buffer(1.5)):
                cg = centerlines[h]["geom"]
                inter = cg.intersection(g.buffer(1.5))
                if not inter.is_empty:
                    covered += inter.length
            if covered < 0.6 * g.length:
                keep.append(a)
        out = keep
    return out


# ===================================================================== graph building

def _extend_and_snap(lines, cfg: Config):
    """Close small gaps: extend dangling ends straight on, or add a short stub to the nearest line."""
    geoms = [l["geom"] for l in lines]
    tree = STRtree(geoms)
    tol = cfg.snap_tolerance
    new = []
    for i, l in enumerate(lines):
        coords = list(l["geom"].coords)
        for end in (0, -1):
            p = coords[end]
            q = coords[1] if end == 0 else coords[-2]
            P = Point(p)
            touching = [h for h in tree.query(P.buffer(0.3)) if h != i]
            if touching:
                continue
            d = unit((p[0] - q[0], p[1] - q[1]))
            ray = LineString([p, (p[0] + d[0] * tol, p[1] + d[1] * tol)])
            best = None
            for h in tree.query(ray, predicate="intersects"):
                if h == i:
                    continue
                x = geoms[h].intersection(ray)
                if x.is_empty:
                    continue
                dist = P.distance(x)
                if dist > 1e-6 and (best is None or dist < best[0]):
                    pts = [x] if x.geom_type == "Point" else list(getattr(x, "geoms", [x]))
                    near = min(pts, key=lambda g: P.distance(g))
                    best = (dist, near.coords[0] if near.geom_type == "Point" else near.interpolate(near.project(P)).coords[0])
            if best:
                if end == 0:
                    coords.insert(0, best[1])
                else:
                    coords.append(best[1])
                continue
            hits = [h for h in tree.query(P.buffer(tol * 0.6)) if h != i]
            if hits:
                h = min(hits, key=lambda k: geoms[k].distance(P))
                tgt = geoms[h].interpolate(geoms[h].project(P))
                if P.distance(tgt) > 0.05:
                    new.append({"geom": LineString([p, tgt.coords[0]]), "kind": l["kind"], "width": l.get("width")})
        l["geom"] = LineString(coords)
    return lines + new


def _cross_circulation(aisles, floor, fl_flags):
    """No centrelines drawn: join the ends of parallel aisles that line up (the usual end-of-row cross aisles)."""
    ends = []
    for a in aisles:
        c = list(a["geom"].coords)
        t = unit((c[-1][0] - c[0][0], c[-1][1] - c[0][1]))
        ang = round(math.degrees(math.atan2(t[1], t[0])) % 180 / 3)
        for p in (c[0], c[-1]):
            ends.append((ang, t, p))
    out = []
    by_ang = defaultdict(list)
    for ang, t, p in ends:
        by_ang[ang].append((t, p))
    for ang, lst in by_ang.items():
        t = lst[0][0]
        n = (-t[1], t[0])
        pts = sorted(lst, key=lambda r: r[1][0] * t[0] + r[1][1] * t[1])
        groups, cur = [], [pts[0]]
        for r in pts[1:]:
            if abs((r[1][0] - cur[-1][1][0]) * t[0] + (r[1][1] - cur[-1][1][1]) * t[1]) <= 3.0:
                cur.append(r)
            else:
                groups.append(cur); cur = [r]
        groups.append(cur)
        for g in groups:
            g.sort(key=lambda r: r[1][0] * n[0] + r[1][1] * n[1])
            for (t1, p1), (t2, p2) in zip(g, g[1:]):
                if 1.0 < math.dist(p1, p2) <= 25:
                    out.append({"geom": LineString([p1, p2]), "kind": "road", "width": None})
    if out:
        fl_flags.append((floor, "review", f"{len(out)} cross-aisle links were inferred between aisle ends (no centreline layer). Check them on the overlay."))
    return out


def build_graph(drw: Drawing, bays, cfg: Config, fl_flags):
    floor = drw.floor
    # 1. drawn centrelines
    cls = []
    for p in drw.paths:
        if p.role != "centerline":
            continue
        pts = p.pts + ([p.pts[0]] if p.closed else [])
        if len(pts) >= 2 and LineString(pts).length > 1.0:
            cls.append({"geom": LineString(pts), "kind": "ramp" if p.ramp else "road", "width": None})
    if not cls:
        fl_flags.append((floor, "warning", "No centreline layer found: circulation roads are derived from bay rows only. Add a centreline layer (e.g. C-ROAD-CL) for ramps and roads without parking."))
    # 2. aisles from bays
    TRACE("derive")
    aisles = derive_aisles(bays, cls, cfg)
    lines = cls + [{"geom": a["geom"], "kind": "aisle", "width": a["width"]} for a in aisles]
    if not lines:
        return []
    if not cls and len(aisles) > 1:
        lines += _cross_circulation(aisles, floor, fl_flags)
    TRACE("snap")
    lines = _extend_and_snap(lines, cfg)
    # 3. node everything
    TRACE("union")
    geoms = [l["geom"] for l in lines if l["geom"].length > 0.01]
    try:
        merged = unary_union(geoms, grid_size=0.001)
    except Exception:
        from shapely import set_precision
        merged = unary_union([set_precision(g, 0.01) for g in geoms])
    pieces = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
    TRACE("typed")
    src_tree = STRtree([l["geom"] for l in lines])
    typed = []
    for pc in pieces:
        if pc.length < 0.05:
            continue
        mid = pc.interpolate(0.5, normalized=True)
        h = src_tree.query_nearest(mid)
        h = int(np.atleast_1d(h)[0])
        typed.append((pc, lines[h]["kind"], lines[h].get("width")))
    # 4. chain pieces into edges between junctions
    def key(p):
        return (round(p[0], 2), round(p[1], 2))
    for _ in range(3):  # drop short aisle spurs left by extensions
        deg = defaultdict(int)
        for pc, k, w in typed:
            deg[key(pc.coords[0])] += 1; deg[key(pc.coords[-1])] += 1
        keep = []
        for pc, k, w in typed:
            a, b = key(pc.coords[0]), key(pc.coords[-1])
            if pc.length < 4.0 and (deg[a] == 1 or deg[b] == 1) and not (deg[a] == 1 and deg[b] == 1):
                continue
            keep.append((pc, k, w))
        typed = keep
    deg = defaultdict(list)
    for i, (pc, k, w) in enumerate(typed):
        deg[key(pc.coords[0])].append(i); deg[key(pc.coords[-1])].append(i)
    used = set()
    chains = []
    def walk(i, start):
        pc, k, w = typed[i]
        coords = list(pc.coords)
        if key(coords[0]) != start:
            coords.reverse()
        seq = [i]
        while True:
            endk = key(coords[-1])
            nxt = [j for j in deg[endk] if j not in used and j not in seq]
            if len(deg[endk]) != 2 or len(nxt) != 1 or typed[nxt[0]][1] != k:
                break
            j = nxt[0]
            c2 = list(typed[j][0].coords)
            if key(c2[0]) != endk:
                c2.reverse()
            coords += c2[1:]
            seq.append(j)
        return coords, seq
    starts = [n for n, l in deg.items() if len(l) != 2] + list(deg.keys())
    for n in starts:
        for i in deg[n]:
            if i in used:
                continue
            coords, seq = walk(i, n)
            used.update(seq)
            k = typed[seq[0]][1]
            ws = [typed[s][2] for s in seq if typed[s][2]]
            chains.append((LineString(coords), k, float(np.median(ws)) if ws else None))
    return chains


def estimate_width(edge: Edge, drw: Drawing, bay_polys_tree, bay_polys, bnd_tree, bnd, cfg: Config, hint):
    """Cast rays left/right at three points along the edge and measure to kerbs, walls or bay fronts."""
    g = edge.geom
    samples = []
    for f in (0.25, 0.5, 0.75):
        p = g.interpolate(f, normalized=True)
        q = g.interpolate(min(g.length, g.project(p) + 0.5))
        r = g.interpolate(max(0, g.project(p) - 0.5))
        t = unit((q.x - r.x, q.y - r.y))
        n = (-t[1], t[0])
        side = []
        for sgn in (1, -1):
            ray = LineString([(p.x + sgn * n[0] * 0.2, p.y + sgn * n[1] * 0.2), (p.x + sgn * n[0] * 9, p.y + sgn * n[1] * 9)])
            best = None
            for tree, geoms in ((bay_polys_tree, bay_polys), (bnd_tree, bnd)):
                if tree is None:
                    continue
                for h in tree.query(ray, predicate="intersects"):
                    d = p.distance(geoms[h].intersection(ray))
                    if best is None or d < best:
                        best = d
            side.append(best)
        if side[0] is not None and side[1] is not None:
            samples.append(side[0] + side[1])
    default = {"aisle": cfg.default_aisle_width, "road": cfg.default_road_width,
               "ramp": cfg.default_ramp_width * (1 if edge.oneway else 2)}[edge.kind]
    if samples:
        w = float(np.median(samples))
        if 2.5 <= w <= 16:
            return w, "measured"
    if hint:
        return hint, "from bay rows"
    return default, "default"


# ===================================================================== whole network

def build_network(floors, cfg: Config) -> Network:
    """floors: list of (Drawing, bays). Order = top floor first."""
    flags = []
    edges = []
    levels = {}
    eid = 0
    for i, (drw, bays) in enumerate(floors):
        levels[drw.floor] = -i * cfg.floor_height
        ff = []
        chains = build_graph(drw, bays, cfg, ff)
        flags.extend(ff)
        bay_polys = [b.poly for b in bays]
        bt = STRtree(bay_polys) if bay_polys else None
        bnd = [LineString([a, b]) for a, b, p in drw.segments(roles=("boundary",))]
        nt = STRtree(bnd) if bnd else None
        arrows = find_arrows(drw)
        fe = []
        for geom, kind, hint in chains:
            eid += 1
            e = Edge(eid, drw.floor, kind, geom)
            e.hint = hint
            fe.append(e)
        TRACE("arrows")
        _apply_arrows(fe, arrows, flags, drw.floor)
        for e in fe:
            TRACE("width")
            e.width, e.width_src = estimate_width(e, drw, bt, bay_polys, nt, bnd, cfg, e.hint)
        _find_gates(fe, drw, cfg)
        edges.extend(fe)
    TRACE("nodes")
    nodes = _unify_nodes(edges, levels, cfg, flags)
    _ramp_z(edges, nodes, levels)
    TRACE("links")
    links = _make_links(edges, nodes, cfg, levels)
    TRACE("cons")
    connectors = _make_connectors(links, nodes, edges, cfg)
    TRACE("conf")
    conflicts = _make_conflicts(links, connectors, cfg, flags)
    net = Network(edges, links, connectors, conflicts, nodes, flags, levels)
    net.drive_side = cfg.drive_side
    return net


def find_arrows(drw: Drawing):
    """[(pos, dir)] from arrow blocks (pointing +x in the block) and small triangles on arrow layers."""
    out = []
    for b in drw.inserts:
        if b.role == "arrow" or re.search(r"ARROW", b.name, re.I):
            th = math.radians(b.rotation)
            out.append((b.pos, (math.cos(th), math.sin(th))))
    if out:
        return out
    for p in drw.paths:
        if not p.closed or len(p.pts) != 3:
            continue
        if p.role != "arrow" and drw.has_layers:
            continue
        a, b, c = p.pts
        poly = LineString([a, b, c, a])
        if not (0.15 <= abs((b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1])) / 2 <= 3.0):
            continue
        sides = [(math.dist(b, c), a, (b, c)), (math.dist(a, c), b, (a, c)), (math.dist(a, b), c, (a, b))]
        _, tip, base = min(sides, key=lambda s: s[0])
        m = ((base[0][0] + base[1][0]) / 2, (base[0][1] + base[1][1]) / 2)
        out.append((tip, unit((tip[0] - m[0], tip[1] - m[1]))))
    return out


def _apply_arrows(edges, arrows, flags, floor):
    if not edges:
        return
    tree = STRtree([e.geom for e in edges])
    for pos, d in arrows:
        P = Point(pos)
        h = tree.query_nearest(P, max_distance=4.0)
        h = np.atleast_1d(h)
        if len(h) == 0:
            flags.append((floor, "review", f"Direction arrow at ({pos[0]:.1f}, {pos[1]:.1f}) is not on any road or aisle"))
            continue
        e = edges[int(h[0])]
        s = e.geom.project(P)
        a = e.geom.interpolate(max(0, s - 0.5)); b = e.geom.interpolate(min(e.geom.length, s + 0.5))
        t = unit((b.x - a.x, b.y - a.y))
        dot = t[0] * d[0] + t[1] * d[1]
        if abs(dot) < 0.5:
            flags.append((floor, "review", f"Arrow at ({pos[0]:.1f}, {pos[1]:.1f}) points across edge {e.id}; ignored"))
            continue
        e.arrow_votes += 1 if dot > 0 else -1
    for e in edges:
        if e.arrow_votes:
            e.oneway = True
            if e.arrow_votes < 0:
                e.geom = LineString(list(e.geom.coords)[::-1])


GATE_RX = {"entry": r"\b(ENTRY|ENTRANCE|IN)\b", "exit": r"\b(EXIT|OUT)\b"}


def _find_gates(edges, drw: Drawing, cfg: Config):
    ends = defaultdict(list)
    for e in edges:
        for which, p in (("u", e.geom.coords[0]), ("v", e.geom.coords[-1])):
            ends[(round(p[0], 2), round(p[1], 2))].append((e, which))
    for k, lst in ends.items():
        if len(lst) != 1:
            continue
        e, which = lst[0]
        if e.kind == "aisle":
            continue
        P = Point(k)
        kinds = set()
        for t in drw.texts:
            if P.distance(Point(t.pos)) <= 15:
                for g, rx in GATE_RX.items():
                    if re.search(rx, t.text, re.I):
                        kinds.add(g)
        gate = "gate" if (not kinds or len(kinds) == 2) else kinds.pop()
        setattr(e, f"gate_{which}", gate if kinds or e.kind == "road" else "ramp-end")


def _unify_nodes(edges, levels, cfg, flags):
    """Node ids per (floor, point); dangling ramp ends on different floors within 8 m become one node."""
    nodes = {}
    def nid(floor, p):
        return (floor, round(p[0], 2), round(p[1], 2))
    for e in edges:
        e.u = nid(e.floor, e.geom.coords[0]); e.v = nid(e.floor, e.geom.coords[-1])
        for n, p in ((e.u, e.geom.coords[0]), (e.v, e.geom.coords[-1])):
            nodes.setdefault(n, {"pt": p, "floor": e.floor, "edges": [], "gate": None})["edges"].append(e)
    # ramp joins
    loose = [(n, d) for n, d in nodes.items() if len(d["edges"]) == 1 and d["edges"][0].kind == "ramp"]
    alias = {}
    used = set()
    pairs = []
    for i, (n1, d1) in enumerate(loose):
        for n2, d2 in loose[i + 1:]:
            if d1["floor"] == d2["floor"]:
                continue
            dist = math.dist(d1["pt"], d2["pt"])
            if dist <= 8:
                pairs.append((abs(levels[d1["floor"]] - levels[d2["floor"]]), dist, n1, n2))
    for _, _, n1, n2 in sorted(pairs):
        if n1 in used or n2 in used:
            continue
        used.update((n1, n2))
        alias[n2] = n1
        nodes[n1]["edges"].extend(nodes[n2]["edges"])
        nodes[n1]["interfloor"] = (nodes[n1]["floor"], nodes[n2]["floor"])
        del nodes[n2]
    for e in edges:
        e.u = alias.get(e.u, e.u); e.v = alias.get(e.v, e.v)
        for which in ("u", "v"):
            g = getattr(e, f"gate_{which}")
            n = getattr(e, which)
            if g == "ramp-end":
                if n in used:
                    setattr(e, f"gate_{which}", None)
                else:
                    setattr(e, f"gate_{which}", "gate")
                    flags.append((e.floor, "review", f"Ramp end at ({nodes[n]['pt'][0]:.1f}, {nodes[n]['pt'][1]:.1f}) matches no ramp on another floor; treated as an entry/exit"))
            if getattr(e, f"gate_{which}"):
                nodes[n]["gate"] = getattr(e, f"gate_{which}")
    return nodes


def _ramp_z(edges, nodes, levels):
    for e in edges:
        z = levels[e.floor]
        e.zu = e.zv = z
        for which in ("u", "v"):
            n = nodes[getattr(e, which)]
            if "interfloor" in n:
                f1, f2 = n["interfloor"]
                setattr(e, f"z{which}", (levels[f1] + levels[f2]) / 2)


def _trim(line: LineString, a: float, b: float):
    L = line.length
    if a + b > 0.6 * L:
        k = 0.6 * L / (a + b)
        a, b = a * k, b * k
    from shapely.ops import substring
    return substring(line, a, L - b)


def _make_links(edges, nodes, cfg, levels):
    links = []
    no = 0
    side = -1 if cfg.drive_side == "right" else 1   # offset sign for the forward link
    for e in edges:
        def trim_at(n):
            d = nodes[n]
            if len(d["edges"]) <= 1:
                return 0.0
            if "interfloor" in d:
                return 1.0
            return min(7.0, max(2.5, max(x.width for x in d["edges"]) / 2 + 0.5))
        g = _trim(e.geom, trim_at(e.u), trim_at(e.v))
        L0 = e.geom.length
        def z_at(pt):
            s = e.geom.project(Point(pt)) / (L0 or 1)
            return e.zu + (e.zv - e.zu) * s
        if e.oneway:
            wd = e.width
            dirs = [(+1, g)]
        else:
            wd = e.width / 2
            fwd = g.offset_curve(side * e.width / 4)
            bwd = g.offset_curve(-side * e.width / 4)
            dirs = [(+1, fwd), (-1, LineString(list(bwd.coords)[::-1]))]
        if e.kind == "aisle":
            # one-way aisle loaded on both sides: lane 1 serves the kerb-side bays, lane 2 the far side
            n_l = 2 if (e.oneway and wd >= 5.0) else 1
        else:
            n_l = max(1, int(wd / 3.0 + 0.15))
        lw = min(wd / n_l, cfg.max_lane_width)
        for d, lg in dirs:
            if lg.is_empty or lg.length < 0.5:
                continue
            if lg.geom_type != "LineString":
                lg = max(lg.geoms, key=lambda x: x.length)
            no += 1
            coords = [(x, y, z_at((x, y)) - levels[e.floor]) for x, y in lg.coords]
            tag = {"aisle": "AISLE", "road": "ROAD", "ramp": "RAMP"}[e.kind]
            lk = Link(no, f"{e.floor} {tag} E{e.id} {'fwd' if d > 0 else 'rev'}", e.floor, e.kind, e, d, coords, n_l, round(lw, 2))
            lk.start_node = e.u if d > 0 else e.v
            lk.end_node = e.v if d > 0 else e.u
            lk.raw_lane_width = wd / n_l
            lk.level_z = levels[e.floor]
            e.links.append(lk)
            links.append(lk)
    return links


def _bezier(p0, t0, p3, t3, handle, n=10):
    p1 = (p0[0] + t0[0] * handle, p0[1] + t0[1] * handle)
    p2 = (p3[0] - t3[0] * handle, p3[1] - t3[1] * handle)
    pts = []
    for i in range(n + 1):
        t = i / n
        a, b, c, d = (1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts


def _end_tangent(coords, at_end):
    if at_end:
        a, b = coords[-2], coords[-1]
    else:
        a, b = coords[0], coords[1]
    return unit((b[0] - a[0], b[1] - a[1]))


def _make_connectors(links, nodes, edges, cfg):
    base = 10000 if len(links) < 10000 else 10 ** (len(str(len(links))) + 1)
    ins, outs = defaultdict(list), defaultdict(list)
    for l in links:
        ins[l.end_node].append(l); outs[l.start_node].append(l)
    cons = []
    no = base
    for n, d in nodes.items():
        dead_end = len(d["edges"]) == 1 and not d.get("gate")
        for a in ins[n]:
            for b in outs[n]:
                same = a.edge is b.edge
                if same and not dead_end:
                    continue
                ta = _end_tangent(a.coords, True)
                tb = _end_tangent(b.coords, False)
                turn = turn_angle(ta, tb)
                if not same and abs(turn) > 140 and "interfloor" not in d:
                    continue
                p0, p3 = a.coords[-1], b.coords[0]
                dist = math.dist(p0[:2], p3[:2])
                handle = max(a.edge.width * 0.9, 2.0) if same else max(dist * 0.45, 1.0)
                pts = _bezier(p0[:2], ta, p3[:2], tb, handle)
                # z offsets are relative to the from-link's level
                za = p0[2]
                zb = p3[2] + (b.level_z - a.level_z)
                zs = [za + (zb - za) * i / (len(pts) - 1) for i in range(len(pts))]
                k = min(a.lanes, b.lanes)
                if turn < -30:      # right turn: rightmost lanes (lane 1 is the right-most lane in Vissim)
                    fl, tl = 1, 1
                elif turn > 30:
                    fl, tl = a.lanes - k + 1, b.lanes - k + 1
                else:
                    fl, tl = 1, 1
                no += 1
                mv = "U-turn" if same else ("left" if turn > 30 else "right" if turn < -30 else "through")
                c = Connector(no, f"{a.floor} L{a.no}>L{b.no} {mv}", a.floor, a, b, fl, tl, k,
                              [(x, y, z) for (x, y), z in zip(pts, zs)], turn, n, min(a.lane_width, b.lane_width))
                a.outs.append(c); b.ins.append(c)
                cons.append(c)
    return cons


def _rank(o):
    if isinstance(o, Link):
        return RANK[o.kind] + 0.5
    straight = abs(o.turn) <= 30
    return RANK[o.frm.kind] + (0.5 if straight else 0.0)


def _heading_at(o, pt):
    line = o.line
    s = line.project(Point(pt))
    a = line.interpolate(max(0, s - 0.5)); b = line.interpolate(min(line.length, s + 0.5))
    return unit((b.x - a.x, b.y - a.y))


def _make_conflicts(links, cons, cfg, flags):
    objs = links + cons
    polys = []
    for o in objs:
        w = (o.lanes * o.lane_width) if isinstance(o, Link) else o.nlanes * o.lane_width
        polys.append(set_precision(o.line.buffer(w / 2, cap_style="flat"), 0.001))
    tree = STRtree(polys)
    out = []
    no = 0
    seen = set()
    for i, o in enumerate(objs):
        for j in tree.query(polys[i], predicate="intersects"):
            j = int(j)
            if j <= i:
                continue
            p = objs[j]
            if o.floor != p.floor:
                continue
            # own connections are not conflicts
            if isinstance(o, Connector) and (p is o.frm or p is o.to):
                continue
            if isinstance(p, Connector) and (o is p.frm or o is p.to):
                continue
            if isinstance(o, Link) and isinstance(p, Link) and o.edge is p.edge:
                continue
            inter = shp_intersection(polys[i], polys[j], grid_size=0.001)
            if inter.area < 1.0:
                continue
            key = (id(o), id(p))
            if key in seen:
                continue
            seen.add(key)
            c = inter.centroid
            pt = (c.x, c.y)
            if isinstance(o, Connector) and isinstance(p, Connector) and o.frm is p.frm:
                kind, status, reason = "diverge", "PASSIVE", "Both start on the same link"
            else:
                kind = "merge" if (isinstance(o, Connector) and isinstance(p, Connector) and o.to is p.to) else "crossing"
                if isinstance(o, Link) and isinstance(p, Link):
                    kind = "overlap"
                ro, rp = _rank(o), _rank(p)
                if ro > rp:
                    status, reason = "TWOYIELDSONE", "Higher road class keeps priority"
                elif rp > ro:
                    status, reason = "ONEYIELDSTWO", "Higher road class keeps priority"
                else:
                    ho, hp = _heading_at(o, pt), _heading_at(p, pt)
                    cross = ho[0] * hp[1] - ho[1] * hp[0]
                    if abs(cross) < 0.2:
                        status, reason = "UNDETERMINED", "Parallel movements of equal class: set priority by hand"
                    else:
                        # p comes from o's right if p heads to o's left (cross > 0)
                        p_from_right = cross > 0
                        if cfg.drive_side == "left":
                            p_from_right = not p_from_right
                        status = "ONEYIELDSTWO" if p_from_right else "TWOYIELDSONE"
                        reason = f"Equal class: give way to traffic from the {'right' if cfg.drive_side == 'right' else 'left'}"
            no += 1
            out.append(ConflictArea(no, o, p, kind, status, reason, pt, o.floor))
    return out
