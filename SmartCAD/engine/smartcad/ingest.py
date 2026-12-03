"""Read DXF / DWG / PDF into a unit-normalised Drawing (metres, original coordinate system)."""
from __future__ import annotations

import math
import os
import re
from dataclasses import dataclass, field

import numpy as np

from .config import Config

INSUNITS_TO_M = {1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1.0, 14: 0.1}
NAMED_UNITS = {"mm": 0.001, "cm": 0.01, "m": 1.0, "in": 0.0254, "ft": 0.3048}


@dataclass
class Path:
    pts: list                 # [(x, y), ...] in drawing units until scaled, then metres
    closed: bool
    layer: str
    role: str | None = None
    ramp: bool = False
    source: str = "line"      # line | poly | block:<name> | pdf


@dataclass
class Text:
    pos: tuple
    text: str
    layer: str
    height: float = 0.0


@dataclass
class Insert:
    name: str
    layer: str
    pos: tuple
    rotation: float           # degrees
    corners: list             # oriented bbox in world coords (4 pts)
    role: str | None = None


@dataclass
class Drawing:
    floor: str
    source: str
    paths: list = field(default_factory=list)
    texts: list = field(default_factory=list)
    inserts: list = field(default_factory=list)
    scale: float = 1.0        # metres per drawing unit (already applied)
    scale_source: str = ""
    notes: list = field(default_factory=list)
    has_layers: bool = True

    def apply_scale(self, s: float):
        self.scale = s
        for p in self.paths:
            p.pts = [(x * s, y * s) for x, y in p.pts]
        for t in self.texts:
            t.pos = (t.pos[0] * s, t.pos[1] * s)
            t.height *= s
        for b in self.inserts:
            b.pos = (b.pos[0] * s, b.pos[1] * s)
            b.corners = [(x * s, y * s) for x, y in b.corners]

    def segments(self, roles=None):
        """Yield (p1, p2, path) for every straight piece, optionally filtered by role."""
        for p in self.paths:
            if roles is not None and p.role not in roles:
                continue
            pts = p.pts + ([p.pts[0]] if p.closed else [])
            for a, b in zip(pts, pts[1:]):
                if a != b:
                    yield a, b, p

    def bounds(self):
        xs, ys = [], []
        for p in self.paths:
            for x, y in p.pts:
                xs.append(x); ys.append(y)
        if not xs:
            return (0, 0, 1, 1)
        return (min(xs), min(ys), max(xs), max(ys))


# --------------------------------------------------------------------- DXF / DWG

def _arc_pts(cx, cy, r, a0, a1, step_deg=10):
    a0, a1 = math.radians(a0), math.radians(a1)
    if a1 < a0:
        a1 += 2 * math.pi
    n = max(2, int(math.degrees(a1 - a0) / step_deg) + 1)
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / (n - 1)), cy + r * math.sin(a0 + (a1 - a0) * i / (n - 1))) for i in range(n)]


def _block_local_bbox(doc, name, cache):
    if name in cache:
        return cache[name]
    from ezdxf import bbox
    blk = doc.blocks.get(name)
    box = None
    if blk is not None:
        try:
            ext = bbox.extents(blk, fast=True)
            if ext.has_data:
                box = (ext.extmin.x, ext.extmin.y, ext.extmax.x, ext.extmax.y)
        except Exception:
            box = None
    cache[name] = box
    return box


def _entity_into(e, drw: Drawing, cfg: Config, doc, layer_override=None, depth=0, bbox_cache=None, src="line"):
    t = e.dxftype()
    layer = e.dxf.get("layer", "0")
    if layer == "0" and layer_override:
        layer = layer_override
    role, ramp = cfg.role_of(layer)

    def add(pts, closed=False):
        if len(pts) >= 2:
            drw.paths.append(Path([(float(x), float(y)) for x, y in pts], closed, layer, role, ramp, src))

    if t == "LINE":
        s, e2 = e.dxf.start, e.dxf.end
        add([(s.x, s.y), (e2.x, e2.y)])
    elif t == "LWPOLYLINE":
        pts = [(p[0], p[1]) for p in e.get_points("xy")]
        if any(abs(b) > 1e-9 for b in (p[4] for p in e.get_points("xyseb"))):
            from ezdxf import path as ezpath
            pts = [(v.x, v.y) for v in ezpath.make_path(e).flattening(0.05)]
            if e.closed and len(pts) > 2 and math.dist(pts[0], pts[-1]) < 1e-9:
                pts = pts[:-1]
        add(pts, bool(e.closed))
    elif t == "POLYLINE":
        try:
            pts = [(v.dxf.location.x, v.dxf.location.y) for v in e.vertices]
            add(pts, bool(e.is_closed))
        except Exception:
            pass
    elif t == "ARC":
        c = e.dxf.center
        add(_arc_pts(c.x, c.y, e.dxf.radius, e.dxf.start_angle, e.dxf.end_angle))
    elif t in ("SPLINE", "ELLIPSE"):
        try:
            add([(v.x, v.y) for v in e.flattening(0.05)])
        except Exception:
            pass
    elif t in ("SOLID", "TRACE", "3DFACE"):
        vs = [e.dxf.vtx0, e.dxf.vtx1, e.dxf.vtx3, e.dxf.vtx2] if t != "3DFACE" else [e.dxf.vtx0, e.dxf.vtx1, e.dxf.vtx2, e.dxf.vtx3]
        pts = []
        for v in vs:
            p = (v.x, v.y)
            if not pts or math.dist(p, pts[-1]) > 1e-9:
                pts.append(p)
        if len(pts) > 1 and math.dist(pts[0], pts[-1]) < 1e-9:
            pts.pop()
        add(pts, True)
    elif t in ("TEXT", "ATTRIB"):
        p = e.dxf.insert
        drw.texts.append(Text((p.x, p.y), e.dxf.text, layer, e.dxf.get("height", 0)))
    elif t == "MTEXT":
        p = e.dxf.insert
        drw.texts.append(Text((p.x, p.y), e.plain_text(), layer, e.dxf.get("char_height", 0)))
    elif t == "INSERT":
        _insert_into(e, drw, cfg, doc, layer, role, depth, bbox_cache)


def _insert_into(e, drw, cfg, doc, layer, role, depth, cache):
    name = e.dxf.name
    box = _block_local_bbox(doc, name, cache)
    m = e.matrix44()
    corners = None
    if box:
        x0, y0, x1, y1 = box
        corners = [tuple(m.transform((x, y, 0)))[:2] for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    p = e.dxf.insert
    ins = Insert(name, layer, (p.x, p.y), e.dxf.get("rotation", 0.0), corners or [], role)
    drw.inserts.append(ins)
    # attributes carry bay numbers / types
    for a in getattr(e, "attribs", []):
        ap = a.dxf.insert
        drw.texts.append(Text((ap.x, ap.y), a.dxf.text, layer, a.dxf.get("height", 0)))
    # Explode into geometry too (a block may hold a whole parking module).
    if depth < 4:
        try:
            for ve in e.virtual_entities():
                _entity_into(ve, drw, cfg, doc, layer, depth + 1, cache, src=f"block:{name}")
        except Exception:
            pass


def read_dxf(path: str, floor: str, cfg: Config) -> Drawing:
    import ezdxf
    from ezdxf import recover
    if path.lower().endswith(".dwg"):
        try:
            from ezdxf.addons import odafc
            doc = odafc.readfile(path)
        except Exception as ex:  # pragma: no cover - depends on ODA install
            raise SystemExit(
                f"{os.path.basename(path)}: DWG needs the free ODA File Converter installed "
                f"(https://www.opendesign.com/guestfiles/oda_file_converter), or save the drawing as DXF. ({ex})")
    else:
        try:
            doc = ezdxf.readfile(path)
        except Exception:
            doc, _ = recover.readfile(path)
    drw = Drawing(floor, os.path.basename(path))
    cache = {}
    for e in doc.modelspace():
        if e.dxftype() == "INSERT":
            layer = e.dxf.get("layer", "0")
            role, _ = cfg.role_of(layer)
            if role == "ignore":
                continue
            _insert_into(e, drw, cfg, doc, layer, role, 0, cache)
        else:
            _entity_into(e, drw, cfg, doc, None, 0, cache)
    drw.paths = [p for p in drw.paths if p.role != "ignore"]
    # Units
    if cfg.units:
        drw.apply_scale(NAMED_UNITS[cfg.units]); drw.scale_source = f"forced ({cfg.units})"
    else:
        iu = doc.header.get("$INSUNITS", 0)
        if iu in INSUNITS_TO_M and iu != 0:
            drw.apply_scale(INSUNITS_TO_M[iu]); drw.scale_source = f"$INSUNITS={iu}"
        else:
            s = guess_scale(drw, cfg, [0.001, 0.01, 1.0, 0.0254, 0.3048])
            drw.apply_scale(s); drw.scale_source = "auto (from bay sizes)"
            drw.notes.append(f"Drawing units not set; scale {s} m/unit guessed from bay sizes.")
    return drw


# --------------------------------------------------------------------- PDF

def read_pdf(path: str, floors: list[str] | None, cfg: Config) -> list[Drawing]:
    import pymupdf
    out = []
    doc = pymupdf.open(path)
    for i, page in enumerate(doc):
        floor = floors[i] if floors and i < len(floors) else f"L{i + 1:02d}"
        drw = Drawing(floor, f"{os.path.basename(path)} p{i + 1}", has_layers=False)
        H = page.rect.height
        for d in page.get_drawings():
            layer = d.get("layer") or "PDF"
            role, ramp = cfg.role_of(layer) if d.get("layer") else (None, False)
            cur = []
            for it in d["items"]:
                kind = it[0]
                if kind == "l":
                    a, b = it[1], it[2]
                    seg = [(a.x, H - a.y), (b.x, H - b.y)]
                    if cur and math.dist(cur[-1], seg[0]) < 1e-6:
                        cur.append(seg[1])
                    else:
                        if len(cur) > 1:
                            drw.paths.append(Path(cur, False, layer, role, ramp, "pdf"))
                        cur = seg
                elif kind == "re":
                    r = it[1]
                    drw.paths.append(Path([(r.x0, H - r.y0), (r.x1, H - r.y0), (r.x1, H - r.y1), (r.x0, H - r.y1)], True, layer, role, ramp, "pdf"))
                elif kind == "qu":
                    q = it[1]
                    drw.paths.append(Path([(p.x, H - p.y) for p in (q.ul, q.ur, q.lr, q.ll)], True, layer, role, ramp, "pdf"))
                elif kind == "c":
                    p0, p1, p2, p3 = it[1:5]
                    pts = []
                    for k in range(9):
                        t = k / 8
                        x = (1-t)**3*p0.x + 3*(1-t)**2*t*p1.x + 3*(1-t)*t*t*p2.x + t**3*p3.x
                        y = (1-t)**3*p0.y + 3*(1-t)**2*t*p1.y + 3*(1-t)*t*t*p2.y + t**3*p3.y
                        pts.append((x, H - y))
                    if cur and math.dist(cur[-1], pts[0]) < 1e-6:
                        cur.extend(pts[1:])
                    else:
                        if len(cur) > 1:
                            drw.paths.append(Path(cur, False, layer, role, ramp, "pdf"))
                        cur = pts
            if len(cur) > 1:
                closed = d.get("closePath", False) or math.dist(cur[0], cur[-1]) < 1e-6
                if closed and math.dist(cur[0], cur[-1]) < 1e-6:
                    cur = cur[:-1]
                drw.paths.append(Path(cur, closed, layer, role, ramp, "pdf"))
        for w in page.get_text("words"):
            x0, y0, x1, y1, word = w[:5]
            drw.texts.append(Text(((x0 + x1) / 2, H - (y0 + y1) / 2), word, "PDF", y1 - y0))
        _finish_pdf(drw, cfg)
        out.append(drw)
    return out


def _finish_pdf(drw: Drawing, cfg: Config):
    if not drw.paths:
        drw.notes.append("Page has no vector linework (scanned image). It needs a vector PDF or DXF; flagged for manual work.")
    if cfg.pdf_scale:
        drw.apply_scale(cfg.pdf_scale); drw.scale_source = "given"
    else:
        # metres per point for common drawing scales 1:N on paper (1 pt = 0.3528 mm)
        cands = [0.0003528 * n for n in (50, 100, 150, 200, 250, 300, 400, 500, 750, 1000)]
        s = guess_scale(drw, cfg, cands)
        drw.apply_scale(s)
        drw.scale_source = f"auto 1:{round(s / 0.0003528)}"
        drw.notes.append(f"PDF scale guessed as 1:{round(s / 0.0003528)} from bay sizes; confirm against a dimension.")


def read_pdfjson(path: str, floors: list[str] | None, cfg: Config) -> list[Drawing]:
    """PDF linework already extracted in the browser by pdf.js (PDF points, y up)."""
    import json
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    out = []
    for i, pg in enumerate(data["pages"]):
        floor = floors[i] if floors and i < len(floors) else f"L{i + 1:02d}"
        drw = Drawing(floor, f"{data.get('name', os.path.basename(path))} p{i + 1}", has_layers=False)
        for p in pg["paths"]:
            pts = [(float(x), float(y)) for x, y in p["pts"]]
            if len(pts) >= 2:
                drw.paths.append(Path(pts, bool(p.get("closed")), "PDF", None, False, "pdf"))
        for t in pg.get("texts", []):
            drw.texts.append(Text((float(t["x"]), float(t["y"])), t["s"], "PDF", float(t.get("h", 0))))
        _finish_pdf(drw, cfg)
        out.append(drw)
    return out


# --------------------------------------------------------------------- scale guess

def guess_scale(drw: Drawing, cfg: Config, candidates: list[float]) -> float:
    """Pick the scale that turns the most segments into a regular stall pattern."""
    lens = []
    for a, b, p in drw.segments():
        if p.role in ("centerline", "boundary", "arrow", "ignore"):
            continue
        lens.append(math.dist(a, b))
    for b in drw.inserts:
        if len(b.corners) == 4:
            lens.append(max(math.dist(b.corners[0], b.corners[1]), math.dist(b.corners[1], b.corners[2])))
    if not lens:
        return candidates[0]
    L = np.array(lens)
    best, score = candidates[0], -1
    lo, hi = cfg.bay_depth
    for s in candidates:
        n = int(((L * s >= lo) & (L * s <= hi + 1.0)).sum())
        if n > score:
            best, score = s, n
    return best


def read_any(path: str, floor: str | None, cfg: Config) -> list[Drawing]:
    ext = path.lower().rsplit(".", 1)[-1]
    if ext == "pdfjson":
        floors = [f.strip() for f in floor.split(",")] if floor else None
        return read_pdfjson(path, floors, cfg)
    if ext == "pdf":
        floors = [f.strip() for f in floor.split(",")] if floor else None
        return read_pdf(path, floors, cfg)
    if ext in ("dxf", "dwg"):
        return [read_dxf(path, floor or os.path.splitext(os.path.basename(path))[0].upper(), cfg)]
    raise SystemExit(f"Unsupported file type: {path} (use DXF, DWG or PDF)")


TEXT_TOTAL = re.compile(r"(?<![A-Z0-9])(\d[\d,]*)\s*(?:NOS\.?|NO\.?)?\s*(CARS?|BAYS?|PARKING|SPACES?|ECS|STALLS?)\b", re.I)
