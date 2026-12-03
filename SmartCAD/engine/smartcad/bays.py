"""Find every parking bay in a Drawing, type it, and work out which end faces the aisle."""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

import numpy as np
from shapely.geometry import Polygon, LineString, Point
from shapely.strtree import STRtree

from .config import Config
from .ingest import Drawing
from .geom import Grid


@dataclass
class Bay:
    floor: str
    endA: tuple               # ((x,y),(x,y)) one short edge
    endB: tuple               # the other short edge
    source: str               # block | rect | stripes
    type: str = "Standard"
    type_source: str = "default"
    label: str | None = None  # number written in the drawing, if any
    front: str | None = None  # "A" or "B": the end that opens onto the aisle
    half_aisle: float | None = None
    flags: list = field(default_factory=list)
    # filled later
    aisle: object = None
    pid: str = ""
    zone: str = ""
    aisle_id: str = ""
    lot_no: int = 0
    link_no: int = 0
    link_pos: float = 0.0

    @property
    def quad(self):
        a0, a1 = self.endA
        b0, b1 = self.endB
        return [a0, a1, b1, b0]

    @property
    def poly(self) -> Polygon:
        return Polygon(self.quad)

    @property
    def center(self):
        q = self.quad
        return (sum(p[0] for p in q) / 4, sum(p[1] for p in q) / 4)

    @property
    def width(self):
        """Clear width measured perpendicular to the stall lines."""
        a0, a1 = self.endA
        b0, _ = self.endB
        u = _unit((b0[0] - a0[0], b0[1] - a0[1]))
        v = (a1[0] - a0[0], a1[1] - a0[1])
        return abs(v[0] * u[1] - v[1] * u[0])

    @property
    def depth(self):
        ma, mb = _mid(*self.endA), _mid(*self.endB)
        return math.dist(ma, mb)

    def front_edge(self):
        return self.endA if self.front != "B" else self.endB

    def back_edge(self):
        return self.endB if self.front != "B" else self.endA

    def front_mid(self):
        return _mid(*self.front_edge())

    def normal(self, end="front"):
        """Outward unit normal of the front (or back) edge."""
        e = self.front_edge() if end == "front" else self.back_edge()
        d = _unit((e[1][0] - e[0][0], e[1][1] - e[0][1]))
        n = (-d[1], d[0])
        m = _mid(*e)
        c = self.center
        if (m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] < 0:
            n = (-n[0], -n[1])
        return n


def _unit(v):
    L = math.hypot(*v) or 1.0
    return (v[0] / L, v[1] / L)


def _mid(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


# --------------------------------------------------------------------- candidates

def _quad_from_rect(pts, cfg: Config, source):
    """4-point closed outline (or 3-sided U) -> Bay if bay sized."""
    if len(pts) == 5 and math.dist(pts[0], pts[-1]) < 1e-6:
        pts = pts[:4]
    if len(pts) != 4:
        return None
    e = [math.dist(pts[i], pts[(i + 1) % 4]) for i in range(4)]
    # long sides are the stall lines
    if e[0] + e[2] >= e[1] + e[3]:
        endA, endB = (pts[0], pts[3]), (pts[1], pts[2])   # short edges e[3] and e[1]
    else:
        endA = (pts[0], pts[1]); endB = (pts[3], pts[2])
    b = Bay("", endA, endB, source)
    w, d = b.width, b.depth
    wl, wh = cfg.bay_width
    dl, dh = cfg.bay_depth
    if wl <= w <= wh and dl <= d <= dh + 1.2:
        return b
    return None


def _stripe_bays(drw: Drawing, cfg: Config):
    """Pair parallel stall lines (the usual way bays are drawn) into bays."""
    segs = []
    dl, dh = cfg.bay_depth
    for a, b, p in drw.segments(roles=(None, "bay")):
        if p.closed and len(p.pts) == 4 and p.source != "pdf":
            continue  # rectangles handled separately
        L = math.dist(a, b)
        if dl - 0.3 <= L <= dh + 1.5:
            segs.append((a, b))
        elif 2 * dl - 0.6 <= L <= 2 * dh + 1.0:
            # one line drawn through a back-to-back double row: split it
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            segs.append((a, m)); segs.append((m, b))
    if len(segs) < 2:
        return []
    S = np.array([[a[0], a[1], b[0], b[1]] for a, b in segs])
    ang = np.degrees(np.arctan2(S[:, 3] - S[:, 1], S[:, 2] - S[:, 0])) % 180
    out = []
    order = np.argsort(ang)
    # cluster angles (1.5 deg tolerance, wrapping at 180)
    groups, cur = [], [order[0]]
    for i in order[1:]:
        if ang[i] - ang[cur[-1]] <= 1.5:
            cur.append(i)
        else:
            groups.append(cur); cur = [i]
    groups.append(cur)
    if len(groups) > 1 and (ang[groups[0][0]] + 180 - ang[groups[-1][-1]]) <= 1.5:
        groups[0] = groups[-1] + groups[0]; groups.pop()
    wl, wh = cfg.bay_width
    for g in groups:
        if len(g) < 2:
            continue
        th = math.radians(float(np.median(ang[g])))
        u = np.array([math.cos(th), math.sin(th)])
        n = np.array([-u[1], u[0]])
        P0, P1 = S[g, :2], S[g, 2:]
        t0, t1 = P0 @ u, P1 @ u
        lo, hi = np.minimum(t0, t1), np.maximum(t0, t1)
        c = ((P0 + P1) / 2) @ n
        idx = np.argsort(c)
        # merge double lines (painted stripe drawn as two lines < 0.35 m apart)
        merged = []
        for k in idx:
            if merged:
                j = merged[-1]
                if c[k] - c[j] < 0.35 and min(hi[k], hi[j]) - max(lo[k], lo[j]) > 0.8 * (hi[k] - lo[k]):
                    continue
            merged.append(k)
        merged = np.array(merged)
        cs = c[merged]
        for ii, k in enumerate(merged):
            Lk = hi[k] - lo[k]
            best = None
            for jj in range(ii + 1, len(merged)):
                j = merged[jj]
                gap = cs[jj] - cs[ii]
                if gap > wh:
                    break
                ov = min(hi[k], hi[j]) - max(lo[k], lo[j])
                if ov < 0.5 * min(Lk, hi[j] - lo[j]):
                    continue
                if gap < wl:
                    if gap <= 0.6:
                        continue  # near-duplicate line
                    break         # something narrower sits in between: not a bay
                best = j
                break
            if best is None:
                continue
            j = best
            a_lo = (lo[k], c[k]); a_hi = (hi[k], c[k])
            b_lo = (lo[j], c[j]); b_hi = (hi[j], c[j])
            to_xy = lambda t, cc: (float(t * u[0] + cc * n[0]), float(t * u[1] + cc * n[1]))
            endA = (to_xy(*a_lo), to_xy(*b_lo))
            endB = (to_xy(*a_hi), to_xy(*b_hi))
            bay = Bay("", endA, endB, "stripes")
            if dl <= bay.depth <= dh + 1.5:
                out.append(bay)
    return out


def detect_bays(drw: Drawing, cfg: Config):
    """Return (bays, stats)."""
    cands = []
    # 1. blocks the size of a bay
    for b in drw.inserts:
        if len(b.corners) == 4 and b.role not in ("arrow", "centerline", "boundary"):
            bay = _quad_from_rect(b.corners, cfg, "block")
            if bay:
                bay.type_source_hint = f"{b.name} {b.layer}"
                cands.append(bay)
    # 2. closed rectangles / 3-sided outlines
    for p in drw.paths:
        if p.role in ("centerline", "arrow", "boundary"):
            continue
        if p.closed and len(p.pts) == 4:
            bay = _quad_from_rect(p.pts, cfg, "rect")
            if bay:
                bay.type_source_hint = p.layer
                cands.append(bay)
        elif not p.closed and len(p.pts) == 4:
            bay = _quad_from_rect(p.pts, cfg, "rect")
            if bay:  # U-shaped outline
                bay.type_source_hint = p.layer
                cands.append(bay)
    # 3. stall lines
    for bay in _stripe_bays(drw, cfg):
        bay.type_source_hint = ""
        cands.append(bay)
    raw = len(cands)

    # de-duplicate: same centre within 0.8 m, keep the most explicit source
    prio = {"block": 0, "rect": 1, "stripes": 2}
    cands.sort(key=lambda b: prio[b.source])
    kept = []
    grid = Grid(1.0)
    for b in cands:
        c = b.center
        if grid.near(c, 0.8):
            continue
        grid.add(c)
        b.floor = drw.floor
        kept.append(b)
    dupes = raw - len(kept)

    _assign_types(kept, drw, cfg)
    _orient(kept, drw, cfg)
    return kept, {"candidates": raw, "duplicates_removed": dupes, "bays": len(kept)}


def _assign_types(bays, drw: Drawing, cfg: Config):
    if not bays:
        return
    polys = [b.poly for b in bays]
    tree = STRtree(polys)
    num = re.compile(r"^[A-Z]{0,3}-?\d{1,5}[A-Z]?$", re.I)
    for t in drw.texts:
        hits = tree.query(Point(t.pos), predicate="within")
        for h in hits:
            b = bays[h]
            ty = cfg.type_of(t.text)
            if ty and b.type_source in ("default", "layer"):
                b.type, b.type_source = ty, f"text '{t.text.strip()}'"
            elif num.match(t.text.strip()) and not b.label:
                b.label = t.text.strip()
    for ins in drw.inserts:
        ty = cfg.type_of(ins.name, ins.layer)
        if not ty:
            continue
        for h in tree.query(Point(ins.pos), predicate="within"):
            b = bays[h]
            if b.type_source in ("default", "layer"):
                b.type, b.type_source = ty, f"symbol '{ins.name}'"
    for b in bays:
        if b.type_source == "default":
            ty = cfg.type_of(getattr(b, "type_source_hint", ""))
            if ty:
                b.type, b.type_source = ty, "block/layer name"
        if b.type_source == "default" and b.width >= cfg.accessible_min_width:
            b.type, b.type_source = "Accessible", "wide bay"
            b.flags.append(f"Bay {b.width:.2f} m wide with no symbol: typed Accessible from width")


def _orient(bays, drw: Drawing, cfg: Config):
    """Decide which short edge faces the aisle and how far away the aisle centre is."""
    if not bays:
        return
    polys = [b.poly for b in bays]
    btree = STRtree(polys)
    bnd = [LineString([a, b]) for a, b, p in drw.segments(roles=("boundary",))]
    ltree = STRtree(bnd) if bnd else None
    cl = [LineString([a, b]) for a, b, p in drw.segments(roles=("centerline",))]
    ctree = STRtree(cl) if cl else None

    def scan(b, idx, end):
        """Distance from the edge to the first obstacle along its outward normal (max 14 m)."""
        e = b.endA if end == "A" else b.endB
        m = _mid(*e)
        b.front = end
        n = b.normal("front")
        ray = LineString([(m[0] + n[0] * 0.05, m[1] + n[1] * 0.05), (m[0] + n[0] * 14, m[1] + n[1] * 14)])
        best, kind = 14.0, None
        for h in btree.query(ray, predicate="intersects"):
            if h == idx:
                continue
            d = Point(m).distance(polys[h].intersection(ray))
            if d < best:
                best, kind = d, "bay"
        if ltree is not None:
            for h in ltree.query(ray, predicate="intersects"):
                d = Point(m).distance(bnd[h].intersection(ray))
                if d < best:
                    best, kind = d, "wall"
        cdist = None
        if ctree is not None:
            for h in ctree.query(ray, predicate="intersects"):
                d = Point(m).distance(cl[h].intersection(ray))
                if cdist is None or d < cdist:
                    cdist = d
        return best, kind, cdist

    for i, b in enumerate(bays):
        dA, kA, cA = scan(b, i, "A")
        dB, kB, cB = scan(b, i, "B")
        # A centreline in front of a bay settles it.
        if cA is not None and (cB is None or cA < cB) and cA < 10:
            choice = "A"
        elif cB is not None and (cA is None or cB < cA) and cB < 10:
            choice = "B"
        else:
            openA, openB = dA > 2.4, dB > 2.4
            if openA and not openB:
                choice = "A"
            elif openB and not openA:
                choice = "B"
            elif openA and openB:
                # both open: the side that sees a facing row across a normal aisle wins
                fA = kA == "bay" and 4.5 <= dA <= 9.5
                fB = kB == "bay" and 4.5 <= dB <= 9.5
                choice = "A" if (fA and not fB) or (fA == fB and dA <= dB) else "B"
                if fA == fB:
                    b.flags.append("Both ends of the bay are open; aisle side guessed")
            else:
                choice = "A" if dA >= dB else "B"
                b.flags.append("Both ends of the bay are blocked; aisle side guessed")
        b.front = choice
        d, k, c = (dA, kA, cA) if choice == "A" else (dB, kB, cB)
        if c is not None and c < 10:
            b.half_aisle = c
        elif k == "bay" and 4.0 <= d <= 12:
            b.half_aisle = d / 2
        elif k == "wall" and 3.0 <= d <= 12:
            b.half_aisle = d / 2
        else:
            b.half_aisle = cfg.default_aisle_width / 2
